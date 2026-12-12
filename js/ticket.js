// Lire un ticket de caisse ou une facture : le texte est lu dans le téléphone (Tesseract, gratuit, sans serveur),
// puis on y cherche le montant payé, le magasin et la date.
import { norm } from "./util.js";

// ------------------------------------------------------------------ analyse du texte (testable sans OCR)
// enseignes connues : [motif dans le texte en majuscules sans accents, nom affiché, catégorie]
const BRANDS = [
  [/CARREFOUR\s*(MARKET|CITY|EXPRESS|CONTACT)?/, "Carrefour", "courses"], [/E\.?\s?LECLERC|\bLECLERC\b/, "Leclerc", "courses"],
  [/\bAUCHAN\b/, "Auchan", "courses"], [/\bLIDL\b/, "Lidl", "courses"], [/\bALDI\b/, "Aldi", "courses"],
  [/INTERMARCHE|\bITM\b/, "Intermarché", "courses"], [/\bMONOPRIX\b/, "Monoprix", "courses"], [/\bFRANPRIX\b/, "Franprix", "courses"],
  [/\bCASINO\b/, "Casino", "courses"], [/\bSUPER\s?U\b|\bHYPER\s?U\b|\bU\s?EXPRESS\b|MAGASINS? U\b/, "Super U", "courses"],
  [/\bNETTO\b/, "Netto", "courses"], [/\bPICARD\b/, "Picard", "courses"], [/\bBIOCOOP\b/, "Biocoop", "courses"],
  [/GRAND\s?FRAIS/, "Grand Frais", "courses"], [/\bCORA\b/, "Cora", "courses"], [/\bSPAR\b/, "Spar", "courses"],
  [/\bG ?20\b/, "G20", "courses"], [/LA VIE CLAIRE/, "La Vie Claire", "courses"], [/NATURALIA/, "Naturalia", "courses"],
  [/\bACTION\b/, "Action", "shopping"], [/\bIKEA\b/, "Ikea", "maison"], [/DECATHLON/, "Decathlon", "shopping"],
  [/\bFNAC\b/, "Fnac", "shopping"], [/\bDARTY\b/, "Darty", "shopping"], [/\bBOULANGER\b/, "Boulanger", "shopping"],
  [/LEROY\s?MERLIN/, "Leroy Merlin", "maison"], [/CASTORAMA/, "Castorama", "maison"], [/BRICO\s?DEPOT/, "Brico Dépôt", "maison"],
  [/BRICOMARCHE/, "Bricomarché", "maison"], [/MR\.?\s?BRICOLAGE/, "Mr Bricolage", "maison"], [/\bGIFI\b/, "Gifi", "maison"],
  [/LA FOIR.?FOUILLE/, "La Foir’Fouille", "maison"], [/MAISONS? DU MONDE/, "Maisons du Monde", "maison"],
  [/\bPRIMARK\b/, "Primark", "shopping"], [/\bZARA\b/, "Zara", "shopping"], [/\bH\s?&\s?M\b/, "H&M", "shopping"], [/\bKIABI\b/, "Kiabi", "shopping"],
  [/SEPHORA/, "Sephora", "shopping"], [/NOCIBE/, "Nocibé", "shopping"], [/\bNORMAL\b/, "Normal", "shopping"],
  [/MC ?DONALD|MCDO/, "McDonald’s", "sorties"], [/BURGER KING/, "Burger King", "sorties"], [/\bKFC\b/, "KFC", "sorties"],
  [/STARBUCKS/, "Starbucks", "sorties"], [/\bPAUL\b/, "Paul", "sorties"], [/O.?TACOS/, "O’Tacos", "sorties"], [/\bQUICK\b/, "Quick", "sorties"],
  [/TOTAL ?ENERGIES|\bTOTAL ACCESS\b/, "TotalEnergies", "voiture"], [/\bESSO\b/, "Esso", "voiture"], [/\bSHELL\b/, "Shell", "voiture"],
  [/\bAVIA\b/, "Avia", "voiture"], [/NORAUTO/, "Norauto", "voiture"], [/FEU VERT/, "Feu Vert", "voiture"], [/SPEEDY/, "Speedy", "voiture"],
  [/PHARMACIE/, "Pharmacie", "sante"], [/\bAMAZON\b/, "Amazon", "shopping"], [/\bSNCF\b/, "SNCF", "voyages"],
];
// lignes du haut qui ne sont pas le nom du magasin
const NOT_NAME = /TICKET|CAISSE|BIENVENUE|MERCI|FACTURE|SIRET|SIREN|\bTVA\b|\bTEL\b|TELEPHONE|\bFAX\b|\bRUE\b|AVENUE|\bAV\b|\bBD\b|BOULEVARD|CHEMIN|ROUTE|PLACE|ALLEE|ZA |ZI |CEDEX|WWW|HTTP|@|\bDATE\b|\bHEURE\b|CLIENT|VENDEUR|COPIE|DUPLICATA|\bN[O°]\b|COMMANDE|BON DE|RECU/;

const AMT = /(\d{1,3}(?:[ .  ]\d{3})*|\d+)\s?[.,]\s?(\d{2})(?!\d)/g;
/** Les montants d'une ligne, en nombres (« 1 234,50 € » → 1234.5). */
export function amountsIn(line) {
  const s = String(line).replace(/(\d)[Oo](?=\d|\b)/g, "$10").replace(/[Oo](?=[.,]\d{2}\b)/g, "0");
  const r = [];
  for (const m of s.matchAll(AMT)) {
    const v = +(m[1].replace(/[ .  ]/g, "") + "." + m[2]);
    if (v > 0 && v < 100000) r.push(v);
  }
  return r;
}

/** Cherche dans le texte d'un ticket : { total, merchant, sure, guess, cat, date }. */
export function parseTicket(text, today = new Date().toISOString().slice(0, 10)) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const N = lines.map((l) => norm(l).replace(/[^A-Z0-9&.,:/'’ -]/g, " ").replace(/\s+/g, " ").trim());

  // --- montant : la ligne « total / net à payer / CB » la plus parlante
  const score = (u) => {
    if (/\bTVA\b|\bH\.?T\.?\b|RENDU|MONNAIE|REMISE|ECONOMI|FIDELITE|CAGNOTTE|POINTS|AVANTAGE|BON D.ACHAT|ARTICLES? VENDU/.test(u) && !/TTC|A PAYER/.test(u)) return 0;
    if (/NET A PAYER|TOTAL A PAYER|MONTANT A PAYER|\bA PAYER\b|TOTAL TTC|MONTANT TTC|TOTAL EUR|TOTAL €/.test(u)) return 10;
    if (/SOUS.?TOTAL/.test(u)) return 3;
    if (/\bTOTAL\b|\bTOTA[L1I]\b/.test(u)) return 8;
    if (/CARTE BANCAIRE|\bCB\b|\bC\.B\.?\b|PAIEMENT|\bPAYE\b|MONTANT|ESPECES|\bDEBIT\b|SANS CONTACT|CONTACTLESS|VISA|MASTERCARD/.test(u)) return 5;
    return 0;
  };
  let best = 0, total = 0;
  N.forEach((u, i) => {
    const s = score(u); if (!s) return;
    let a = amountsIn(lines[i]);
    if (!a.length && lines[i + 1] && !score(N[i + 1])) a = amountsIn(lines[i + 1]);   // le montant est parfois sur la ligne d'en dessous
    if (!a.length) return;
    const v = a[a.length - 1];
    if (s > best || (s === best && v > total)) { best = s; total = v; }
  });
  if (!total) {
    // sinon : le montant qui revient plusieurs fois (total puis paiement), à défaut le plus grand
    const all = lines.flatMap(amountsIn), cnt = {};
    for (const v of all) cnt[v] = (cnt[v] || 0) + 1;
    const twice = Object.keys(cnt).filter((k) => cnt[k] > 1).map(Number);
    total = twice.length ? Math.max(...twice) : all.length ? Math.max(...all) : 0;
  }

  // --- magasin : une enseigne connue (en haut d'abord), sinon on devine avec la première ligne qui ressemble à un nom
  let merchant = "", cat = "", sure = false;
  for (const zone of [N.slice(0, 12).join("\n"), N.join("\n")]) {
    const b = BRANDS.find(([re]) => re.test(zone));
    if (b) { merchant = b[1]; cat = b[2]; sure = true; break; }
  }
  let guess = "";
  if (!sure) {
    for (let i = 0; i < Math.min(lines.length, 6); i++) {
      const raw = lines[i], u = N[i], letters = (raw.match(/\p{L}/gu) || []).length;
      if (letters < 3 || letters / raw.replace(/\s/g, "").length < 0.75 || NOT_NAME.test(u) || amountsIn(raw).length) continue;
      if (/^\W/.test(raw) || raw.length > 32) continue;
      guess = raw.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, a, c) => a + c.toUpperCase());
      break;
    }
  }

  // --- date : jj/mm/aa(aa), pas dans le futur
  let date = "";
  for (const m of lines.join(" ").matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g)) {
    const d = +m[1], mo = +m[2], y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 2015) continue;
    const iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (iso <= today) { date = iso; break; }
  }
  return { total: Math.round(total * 100) / 100, merchant, sure, guess, cat, date };
}

// ------------------------------------------------------------------ lecture de l'image (dans le navigateur)
let worker = null, idle = 0;
async function getWorker(onProgress) {
  clearTimeout(idle);
  if (!worker) {
    const { default: T } = await import("./vendor/ocr/tesseract.esm.min.js");
    const base = new URL("./vendor/ocr/", import.meta.url).href;
    worker = T.createWorker("fra", 1, {
      workerPath: base + "worker.min.js", corePath: base, langPath: base.replace(/\/$/, ""), gzip: true,
      logger: (m) => worker && worker._onP && m.status === "recognizing text" && worker._onP(m.progress),
    }).catch((e) => { worker = null; throw e; });
  }
  const w = await worker;
  worker._onP = onProgress;
  return w;
}
// libère la mémoire si on ne s'en sert plus
function releaseLater() { clearTimeout(idle); idle = setTimeout(async () => { const w = worker; worker = null; if (w) (await w).terminate(); }, 90000); }

/** Photo → canvas en niveaux de gris, pas trop grand (plus rapide et plus net pour la lecture). */
async function toCanvas(file) {
  let img;
  try { img = await createImageBitmap(file); }
  catch {
    img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error("Cette image n’a pas pu être ouverte.")); i.src = URL.createObjectURL(file); });
  }
  const w0 = img.width, h0 = img.height, k = Math.min(1, 2200 / Math.max(w0, h0));
  const c = document.createElement("canvas"); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
    const v = Math.max(0, Math.min(255, (g - 128) * 1.35 + 128));   // un peu plus de contraste
    p[i] = p[i + 1] = p[i + 2] = v;
  }
  ctx.putImageData(d, 0, 0);
  return c;
}

/** Lit une photo de ticket (ou un PDF de facture) et renvoie ce qu'on y trouve, avec le texte lu. */
export async function readTicket(file, onProgress = () => {}) {
  let text;
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) {
    const { pdfText } = await import("./pdf.js");
    text = await pdfText(await file.arrayBuffer());
    if (text.replace(/\s/g, "").length < 10) throw new Error("Ce PDF ne contient qu’une image : fais-en une capture d’écran et choisis la capture.");
  } else {
    let w;
    try { w = await getWorker(onProgress); }
    catch (e) { throw new Error("La lecture des tickets n’a pas pu se charger (" + ((e && e.message) || e) + "). Il faut du réseau la première fois."); }
    try { text = (await w.recognize(await toCanvas(file))).data.text; }
    finally { releaseLater(); }
  }
  return { ...parseTicket(text), text };
}
