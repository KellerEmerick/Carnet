// Comprendre un relevé : trouver l'en-tête, les colonnes, les opérations, le compte et le solde.
import { norm } from "./util.js";
import { parseAmount, parseDate } from "./parse.js";

const HEAD_KW = /date|libell|montant|d[ée]bit|cr[ée]dit|op[ée]ration|description|valeur|somme|intitul|d[ée]tail|commer[cç]ant|amount|completed|started|product|produit|sortant|entrant|money|solde|balance|paid/i;
const BAL_RE = /^(SITUATION AU|SOLDE|ANCIEN SOLDE|NOUVEAU SOLDE|SOLDE INITIAL|SOLDE CREDITEUR|SOLDE DEBITEUR|SOLDE EN FIN|REPORT|A REPORTER|TOTAL DES OPERATIONS|TOTAL DES MOUVEMENTS|SOUS-?TOTAL|TOTAL)\b/;
const END_BAL_RE = /SOLDE (EN FIN|FINAL|CREDITEUR|DEBITEUR|AU)|NOUVEAU SOLDE|SITUATION AU/;

// Catégories écrites par certaines banques (Caisse d'Épargne…) → nos catégories
const CAT_GUESS = {
  courses: ["HYPER/SUPERMARCHE", "HYPER SUPERMARCHE", "SUPERMARCHE", "ALIMENTATION", "COURSES", "GROCERIES"],
  sorties: ["BAR", "RESTAURANT", "RESTAURATION RAPIDE", "RESTAURANTS", "SORTIES", "RESTAURANTS ET SORTIES", "LOISIRS", "RESTAURANTS"],
  transport: ["CARBURANT", "PEAGE ET STATIONNEMENT", "TRANSPORTS", "TRANSPORT", "TRANSPORTS EN COMMUN", "TRAIN", "AVION"],
  voiture: ["ENTRETIEN DE VEHICULE", "ENTRETIEN VEHICULE", "AUTO ET MOTO"],
  voyages: ["VOYAGES", "HOTELS", "VOYAGES ET VACANCES", "VACANCES", "TRAVEL"],
  loisirs: ["CULTURE", "SPECTACLES", "LOISIRS ET CULTURE", "ENTERTAINMENT"],
  maison: ["BRICOLAGE ET JARDINAGE", "MAISON", "BRICOLAGE", "JARDIN", "AMEUBLEMENT ET APPAREIL"],
  beaute: ["COIFFEUR", "ESTHETIQUE", "BEAUTE", "SOINS ET BEAUTE", "COIFFEUR ET ESTHETIQUE"],
  cadeaux: ["CADEAUX", "GIFTS"],
  enfants: ["ENFANTS", "GARDE D'ENFANTS", "SCOLARITE ET ENFANTS"],
  animaux: ["ANIMAUX", "ANIMAUX DE COMPAGNIE"],
  education: ["EDUCATION", "FORMATION", "ETUDES"],
  dons: ["DONS", "DONS ET CHARITES", "ASSOCIATIONS"],
  frais: ["FRAIS BANCAIRES", "FRAIS BANCAIRES ET COTISATIONS", "FEE", "FEES", "COMMISSIONS", "FRAIS"],
  change: ["EXCHANGE", "CHANGE", "CHANGES", "ECHANGE", "CHANGE DE DEVISES"],
  logement: ["LOYERS ET TRAITES", "LOYER", "HABITATION", "LOGEMENT"],
  energie: ["ENERGIE EAU, GAZ, ELECTRICITE, FIOUL", "ENERGIE", "EAU", "ELECTRICITE", "GAZ"],
  abonnements: ["INTERNET ET TELEPHONIE", "TELEPHONIE", "INTERNET", "ABONNEMENTS"],
  sante: ["PHARMACIE", "MUTUELLE", "SANTE", "MEDECIN"],
  sport: ["SPORT", "SPORT, GYM ET EQUIPEMENT"],
  shopping: ["VETEMENTS ET CHAUSSURES", "SHOPPING", "HIGH-TECH/ELECTROMENAGER"],
  assurances: ["ASSURANCES", "ASSURANCE"],
  impots: ["IMPOTS ET TAXES", "IMPOTS", "TAXES"],
  retraits: ["RETRAIT D'ESPECES", "RETRAITS", "RETRAIT", "CASH", "ATM", "DAB"],
  epargne: ["LIVRETS", "EPARGNE", "PLACEMENT FINANCIER"],
  revenus: ["SALAIRES", "SALAIRE", "REVENUS", "AIDES ET ALLOCATIONS"],
  interne: ["VIREMENT INTERNE", "VIREMENTS INTERNES"],
};
const GUESS = Object.fromEntries(Object.entries(CAT_GUESS).flatMap(([c, ks]) => ks.map((k) => [k, c])));
export const bankCategory = (src) => GUESS[norm(src)] || "";

/** Trouve la ligne d'en-tête : celle qui contient le plus de mots attendus (au moins 2). */
function findHeader(rows) {
  let best = -1, score = 1;
  rows.slice(0, 400).forEach((r, i) => {
    const s = r.filter((c) => typeof c === "string" && c.length < 60 && HEAD_KW.test(c)).length;
    if (s > score) { score = s; best = i; }
  });
  return best;
}

function mapColumns(heads) {
  const find = (rx, not) => heads.findIndex((h) => rx.test(h) && !(not && not.test(h)));
  let d = find(/date.*comptab/i);
  if (d < 0) d = find(/completed|date de fin/i);
  if (d < 0) d = find(/date.*(op[ée]r|transac)/i);
  if (d < 0) d = find(/date/i, /valeur|start|d[ée]but/i);
  if (d < 0) d = find(/date/i);
  const l1 = find(/libell|description|intitul|motif|nature|commer[cç]ant|enseigne|op[ée]ration/i, /date|compl|montant|type|num[ée]ro/i);
  let l2 = find(/compl[ée]ment|libell.*2|informations/i);
  if (l2 === l1) l2 = -1;
  const a = find(/montant|somme|amount/i);
  const deb = find(/d[ée]bit|sortant|money out|paid out|withdraw|d[ée]pense/i, /date/i), cre = find(/cr[ée]dit|entrant|money in|paid in|deposit|recette/i, /date/i);
  const fee = find(/^(fee|frais)$/i);
  const state = find(/^(state|[ée]tat)$/i);
  const product = find(/^(product|produit)$/i);
  const bal = find(/^(balance|solde)$/i);
  const sub = find(/sous.?cat/i), par = find(/^\s*cat[ée]gorie/i, /sous/i);
  let cat = sub >= 0 && par >= 0 ? sub : par;
  if (cat < 0) cat = find(/^type$/i); // Revolut : EXCHANGE, FEE, ATM…
  const mode = deb >= 0 && cre >= 0 && a < 0 ? "split" : a >= 0 ? "single" : deb >= 0 ? "split" : "single";
  return { d, l1, l2, a, deb, cre, fee, state, product, bal, cat, catParent: sub >= 0 ? par : -1, mode };
}

/** Relevé sans en-tête (LCL…) : on devine les colonnes d'après le contenu. */
function guessColumns(rows) {
  const width = Math.max(...rows.map((r) => r.length));
  const sample = rows.slice(0, 60);
  const score = (i, f) => sample.filter((r) => f(r[i])).length;
  let d = -1, best = 0;
  for (let i = 0; i < width; i++) { const s = score(i, (v) => parseDate(v)); if (s > best) { best = s; d = i; } }
  let a = -1; best = 0;
  for (let i = 0; i < width; i++) {
    if (i === d) continue;
    const s = score(i, (v) => v !== "" && !isNaN(parseAmount(v)) && !parseDate(v));
    if (s > best) { best = s; a = i; }
  }
  let l1 = -1; best = 0;
  for (let i = 0; i < width; i++) {
    if (i === d || i === a) continue;
    const len = sample.reduce((n, r) => n + (typeof r[i] === "string" && isNaN(parseAmount(r[i])) ? r[i].length : 0), 0);
    if (len > best) { best = len; l1 = i; }
  }
  return { d, l1, l2: -1, a, deb: -1, cre: -1, fee: -1, state: -1, product: -1, bal: -1, cat: -1, catParent: -1, mode: "single" };
}

function detectBank(heads, text) {
  const h = norm(heads.join("|"));
  if (/COMPLETED DATE|DATE DE FIN/.test(h) && /PRODUCT|PRODUIT/.test(h)) return "Revolut";
  if (/LIBELLE SIMPLIFIE/.test(h)) return "Caisse d’Épargne";
  if (/DEBIT EUROS|CREDIT EUROS/.test(h)) return "Crédit Agricole";
  if (/CAISSE D.?EPARGNE/.test(text)) return "Caisse d’Épargne";
  if (/CREDIT AGRICOLE/.test(text)) return "Crédit Agricole";
  if (/\bLCL\b|CREDIT LYONNAIS/.test(text)) return "LCL";
  if (/REVOLUT/.test(text) || /FR\d{2} ?2823 ?3/.test(text)) return "Revolut";
  return "";
}

/** Identifiant du compte trouvé dans le fichier (IBAN, n° de compte) ou dans son nom. */
function detectIdent(topText, fileName) {
  const t = topText.replace(/\s+/g, "");
  const iban = t.match(/FR\d{2}[0-9A-Z]{23}/);
  if (iban) return iban[0].slice(-11, -2);   // le n° de compte dans l'IBAN
  const acc = (topText + " " + fileName).match(/\b(\d{11})\b/) || (topText + " " + fileName).match(/\b(\d{8,12})\b/);
  return acc ? acc[1] : "";
}

/**
 * Analyse un relevé déjà lu (readBankFile). Renvoie :
 * { bank, ident, name, type, tx:[{d,l,a,bankCat}], balance:{date,bal}|null, skipped }
 */
export function analyse(sheets, fileName = "") {
  const results = [];
  for (const sh of sheets) {
    const rv = revolutFull(sh.rows);
    if (rv) { results.push(...rv); continue; }
    const ctx = sh.rows.slice(0, 15).map((r) => r.join(" ")).join(" ");
    const blocks = splitBlocks(sh.rows);
    let part = [];
    if (blocks.length > 1) {
      // relevé en plusieurs parties (Revolut : récapitulatif, infos du compte, puis les opérations…)
      for (const b of blocks) {
        if (/ATTENTE|PENDING|EN COURS/.test(norm(b.title))) continue;
        const r = analyseSheet(b.rows, fileName, b.title || sh.name, false, ctx);
        if (r && r.tx.length) part.push(r);
      }
      // un seul fichier = un seul compte courant : on recolle les morceaux (périodes, années…)
      const cur = part.filter((r) => r.type === "courant");
      if (cur.length > 1) {
        const m = mergeParts(cur);
        part = [m, ...part.filter((r) => r.type !== "courant")];
      }
      results.push(...part);
      if (part.length) continue;
    }
    let r = analyseSheet(sh.rows, fileName, sh.name);
    if (!r || !r.tx.length) r = analyseSheet(sh.rows, fileName, sh.name, true) || r;
    if (r && r.tx.length) results.push(r);
  }
  if (!results.length) {
    // indice pour comprendre (sans montants ni dates) : les intitulés de colonnes
    const sh = sheets.find((x) => x.rows.length) || { rows: [] };
    const heads = sh.rows.slice(0, 4).flat().filter((c) => typeof c === "string" && c && !/\d/.test(c)).slice(0, 8).map((c) => c.slice(0, 20));
    const cols = Math.max(0, ...sh.rows.slice(0, 10).map((r) => r.length));
    throw new Error(`Je n’ai trouvé aucune opération dans « ${fileName} ». (${sh.rows.length} lignes, ${cols} colonnes${heads.length ? " · " + heads.join(" | ") : ""})`);
  }
  return results;
}

export function mergeParts(list) {
  const key = (t) => `${t.d}|${t.a}|${t.l}`;
  const best = new Map(); // même opération présente dans 2 morceaux : on la garde une fois
  for (const r of list) {
    const n = new Map();
    for (const t of r.tx) { const k = key(t); n.set(k, (n.get(k) || []).concat(t)); }
    for (const [k, arr] of n) if (!best.has(k) || best.get(k).length < arr.length) best.set(k, arr);
  }
  const tx = [...best.values()].flat().sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  const last = (r) => r.tx.reduce((m, t) => (t.d > m ? t.d : m), "");
  const bd = (r) => r.balance.date || last(r);
  const withBal = list.filter((r) => r.balance != null).sort((a, b) => (bd(a) < bd(b) ? 1 : -1));
  const first = list[0];
  return { ...first, overdraft: list.map((r) => r.overdraft).filter(Boolean).pop(), tx, balance: withBal.length ? withBal[0].balance : null, skipped: list.reduce((s, r) => s + r.skipped, 0), sheet: first.sheet, diag: { ...first.diag, parts: list.length } };
}

// ---------------------------------------------------------------- relevé complet Revolut (CSV « tous les comptes »)
// Récapitulatifs (IBAN, solde de clôture de chaque compte) puis relevés de transactions :
// Compte personnel (EUR), (USD)…, Compte joint (EUR), Pockets (« Noël (EUR) »…), Épargne, Investissements, Cryptos.
const cell = (r, i) => String((r && r[i]) ?? "").trim();
const one = (r) => { const c = r.filter((x) => String(x ?? "").trim() !== ""); return c.length === 1 ? String(c[0]).trim() : ""; };
function revolutFull(rows) {
  const group = (t) => /R[ée]capitulatifs?$/i.test(t) ? "sum" : /(Relev[ée]s de transactions|Transaction Statements)$/i.test(t) ? "tx" : "";
  if (!rows.some((r) => /^Comptes courants R[ée]capitulatifs?$/i.test(one(r)))) return null;
  const infos = [], blocks = [];
  let part = "", kind = "", title = "", info = null;
  const seen = {};
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], t = one(r);
    const g = t && group(t);
    if (g) { part = g; kind = /^Comptes courants/i.test(t) ? "courant" : /^Comptes [ée]pargne/i.test(t) ? "epargne" : "autre"; continue; }
    if (t && /\([A-Z]{3}\)$/.test(t) && !/^Relev/i.test(t)) {
      title = t.replace(/\s+/g, " ");
      const key = kind + "|" + title; seen[key] = (seen[key] || 0) + (part === "sum" ? 1 : 0);
      if (part === "sum") { info = { kind, title, n: seen[key], iban: "", close: null, closed: false }; infos.push(info); }
      else { blocks.push({ kind, title, n: (blocks.filter((b) => b.kind === kind && b.title === title).length) + 1, rows: [] }); }
      continue;
    }
    if (part === "sum" && info) {
      if (/^Num[ée]ro de compte/i.test(cell(r, 0)) && /^FR\d{2}/.test(cell(r, 1))) info.iban = cell(r, 1);
      if (/^Date de fermeture$/i.test(cell(r, 2)) && cell(r, 3)) info.closed = true;
      if (/^Solde de cl[ôo]ture$/i.test(cell(r, 2))) info.close = parseAmount(cell(r, 3));
    }
    if (part === "tx" && blocks.length && title) blocks[blocks.length - 1].rows.push(r);
  }
  const out = [];
  const read = (b) => {
    const tx = []; let head = null, bal = null;
    for (const r of b.rows) {
      if (/^Date$/i.test(cell(r, 0))) {
        const h = r.map((c) => String(c ?? ""));
        head = { a: h.findIndex((c) => /entrant.?\/.?sortant|^Net interest$|int[ée]r[êe]ts? nets?/i.test(c)), bal: h.findIndex((c) => /^Solde$/i.test(c)), cat: h.findIndex((c) => /^Cat[ée]gorie$/i.test(c)) };
        if (head.a < 0) head = null;
        continue;
      }
      if (!head || /^Total$/i.test(cell(r, 0))) continue;
      const d = parseDate(cell(r, 0)), a = parseAmount(cell(r, head.a)), l = cell(r, 1);
      if (!d || isNaN(a) || !l || Math.abs(a) < 0.005) continue;
      tx.push({ d, l, a: Math.round(a * 100) / 100, bankCat: head.cat >= 0 ? cell(r, head.cat) : "" });
      if (head.bal >= 0 && cell(r, head.bal) !== "") { const v = parseAmount(cell(r, head.bal)); if (!isNaN(v) && (!bal || d >= bal.date)) bal = { date: d, bal: v }; }
    }
    return { tx, bal };
  };
  const last = (tx) => tx.reduce((m, t) => (t.d > m ? t.d : m), "");
  const infoOf = (b) => infos.find((x) => x.kind === b.kind && x.title === b.title && x.n === b.n) || infos.find((x) => x.kind === b.kind && x.title === b.title) || {};
  // 1. compte personnel : toutes les devises ensemble (montants convertis en €)
  const perso = blocks.filter((b) => b.kind === "courant" && /^Compte personnel/i.test(b.title));
  if (perso.length) {
    const tx = perso.flatMap((b) => read(b).tx).sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0));
    const ib = infos.filter((x) => x.kind === "courant" && /^Compte personnel/i.test(x.title));
    const close = ib.reduce((s, x) => s + (x.close || 0), 0);
    out.push({ bank: "Revolut", ident: (ib.find((x) => x.iban) || {}).iban || "", type: "courant", name: "Revolut", tx, balance: ib.length ? { date: last(tx), bal: Math.round(close * 100) / 100 } : null, skipped: 0, sheet: "Compte personnel" });
  }
  // 2. comptes joints, Pockets encore ouvertes, compte épargne
  for (const b of blocks) {
    if (b.kind === "courant" && /^Compte personnel/i.test(b.title)) continue;
    if (b.kind !== "courant" && b.kind !== "epargne") continue;
    const inf = infoOf(b), { tx, bal } = read(b);
    const joint = /^Compte joint/i.test(b.title), name = b.title.replace(/\s*\([A-Z]{3}\)$/, "").trim();
    if (inf.closed && !(inf.close > 0)) continue; // Pocket fermée : rien à suivre
    if (!(inf.close > 0) && (!tx.length || last(tx) < new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10))) continue; // vide depuis longtemps
    const ident = joint ? inf.iban || "joint-" + b.n : (inf.iban || "revolut") + ":" + norm(name);
    out.push({ bank: "Revolut", ident, type: joint ? "joint" : "livret", name: joint ? "Revolut joint" : b.kind === "epargne" ? "Revolut épargne" : "Pocket " + name, tx,
      balance: inf.close != null ? { date: last(tx) || (bal && bal.date) || "", bal: inf.close } : bal, skipped: 0, sheet: b.title });
  }
  return out.length ? out : null;
}

/** Découpe une feuille là où commence un tableau d'opérations (une ligne d'en-tête avec une colonne « date »). */
function splitBlocks(rows) {
  const heads = [];
  rows.forEach((r, i) => {
    const kw = r.filter((c) => typeof c === "string" && c.length < 60 && HEAD_KW.test(c)).length;
    if (kw >= 2 && r.some((c) => typeof c === "string" && /^\s*(date|completed|started)/i.test(c)) && !r.some((c) => typeof c === "string" && /\d{2}[/.-]\d{2}/.test(c))) heads.push(i);
  });
  return heads.map((h, k) => {
    let title = "";
    for (let j = h - 1; j >= Math.max(0, h - 3); j--) { const cells = rows[j].filter((c) => c !== "" && c != null); if (cells.length === 1 && typeof cells[0] === "string") { title = cells[0]; break; } }
    return { title, rows: rows.slice(h, heads[k + 1] ?? rows.length) };
  });
}

function analyseSheet(rows, fileName, sheetName, guess = false, ctx = "") {
  if (!rows.length) return null;
  const h = guess ? -1 : findHeader(rows);
  const heads = h >= 0 ? rows[h].map((c) => String(c ?? "")) : [];
  const mp = h >= 0 ? mapColumns(heads) : guessColumns(rows);
  if (mp.d < 0 || mp.l1 < 0 || (mp.mode === "single" && mp.a < 0)) return null;
  const top = ctx + " " + rows.slice(0, Math.max(h, 0) + 1).map((r) => r.join(" ")).join(" ");
  const bank = detectBank(heads, norm(top + " " + fileName));
  const tx = [];
  let skipped = 0, balance = null;
  const why = { date: 0, montant: 0, "libellé": 0, "état": 0, produit: 0 };
  for (const r of rows.slice(h + 1)) {
    const label = [r[mp.l1], mp.l2 >= 0 ? r[mp.l2] : ""].map((x) => String(x ?? "").trim()).filter(Boolean).join(" · ")
      .replace(/\s+/g, " ");
    const d = parseDate(r[mp.d]);
    let a;
    if (mp.mode === "split") {
      const de = parseAmount(r[mp.deb]), cr = parseAmount(r[mp.cre]);
      a = (isNaN(cr) ? 0 : Math.abs(cr)) - (isNaN(de) ? 0 : Math.abs(de));
      if (isNaN(de) && isNaN(cr)) a = NaN;
    } else a = parseAmount(r[mp.a]);
    // Lignes de solde : on garde le solde de fin pour caler le compte
    const nl = norm(label || r.join(" "));
    if (BAL_RE.test(nl) || (!d && /SOLDE/.test(norm(r.join(" "))))) {
      const nums = r.map(parseAmount).filter((x) => !isNaN(x));
      const dd = r.map(parseDate).find(Boolean) || (norm(r.join(" ")).match(/(\d{2}\/\d{2}\/\d{4})/) || [])[1];
      if (nums.length && END_BAL_RE.test(norm(r.join(" ")))) balance = { date: typeof dd === "string" && dd.includes("/") ? parseDate(dd) : dd || null, bal: nums[nums.length - 1] };
      continue;
    }
    if (!d || isNaN(a) || !label) { skipped++; why[!d ? "date" : isNaN(a) ? "montant" : "libellé"]++; continue; }
    if (mp.state >= 0 && r[mp.state] && !/COMPLETED|TERMIN|EFFECTU/.test(norm(r[mp.state]))) { skipped++; why.état++; continue; }
    if (mp.product >= 0 && /SAVINGS|EPARGNE|COFFRE|POCKET/.test(norm(r[mp.product]))) { skipped++; why.produit++; continue; }
    if (mp.fee >= 0) { const f = parseAmount(r[mp.fee]); if (!isNaN(f) && f) a -= Math.abs(f); }
    if (Math.abs(a) < 0.005) { skipped++; continue; }
    const bankCat = mp.cat >= 0 ? String(r[mp.cat] ?? "") : "";
    tx.push({ d, l: label, a: Math.round(a * 100) / 100, bankCat });
  }
  if (!balance && mp.bal >= 0) balance = latestBalance(rows, h, mp);
  if (balance && !balance.date && tx.length) balance.date = tx.reduce((m, t) => (t.d > m ? t.d : m), "");
  const savTitle = ctx ? /LIVRET|\bLEP\b|LDDS|\bPEL\b|\bCEL\b|ASSURANCE VIE|\bPEA\b|EPARGNE|COFFRE|SAVINGS|POCKET/.test(norm(sheetName))
    : /^(LIVRET|LEP|LDDS|PEL|CEL|ASSURANCE VIE|PEA|EPARGNE)\b/.test(norm(sheetName));
  const ident = savTitle ? "" : detectIdent(top, fileName);
  const isSav = savTitle || (!ctx && /LIVRET|LDDS|\bLEP\b/.test(norm(top)));
  return { bank, ident, type: isSav ? "livret" : "courant", tx, balance, skipped, sheet: sheetName, diag: { header: h, heads, map: mp, why, rows: rows.length } };
}

function latestBalance(rows, h, mp) {
  let best = null;
  for (const r of rows.slice(h + 1)) {
    if (r[mp.bal] === "" || r[mp.bal] == null) continue;
    const d = parseDate(r[mp.d]), b = parseAmount(r[mp.bal]);
    if (d && !isNaN(b) && (!best || d >= best.date)) best = { date: d, bal: b };
  }
  return best;
}

// ================================================================ diagnostic (sans données personnelles)
const KEEP_WORD = /^(janv|fevr|fev|mars|avr|mai|juin|juil|aout|sept|oct|nov|dec|jan|feb|mar|apr|may|jun|jul|aug|sep|eur|usd|gbp|completed|pending|reverted|declined|termine|en|attente|card|payment|transfer|topup|exchange|cb|vir|prlv|carte|virement|paiement|recharge|current|savings|courant|epargne|releve|transactions?|compte|personnel|coffre|du|au|de|des|solde|ouverture|cloture|recapitulatif|sortants?|entrants?|commission|frais|date|debit|credit|valeur|operations?|libelle|total|nouveau|ancien|precedent|carte|differe|livret|ldds|lep|pel|depots?|cheques?|n|no|iban|bic|page|euros?|prelevement|prlv|sepa|retrait|dab|cotisation|crediteur|debiteur|periode|detail|mouvements|situation|encours|pret|immobilier|assurance|vie|joint|caisse|a|le|la|les|par|sur|vos|votre|interets|remise|cheque|achat|facture|d|l)\.?$/i;
export function maskCell(c) {
  if (c == null || c === "") return "";
  const s = String(c);
  return s.replace(/\p{L}+\.?/gu, (w) => (KEEP_WORD.test(w.normalize("NFD").replace(/[\u0300-\u036f]/g, "")) ? w : w[0] === w[0].toUpperCase() ? "Xx" : "xx"))
    .replace(/\d/g, "9").slice(0, 40);
}
/** Structure du fichier pour comprendre un import raté : lignes d'en-tête en clair, lignes de données masquées. */
export function diagnose(sheets, fileName, results = []) {
  const out = [`Fichier : ${String(fileName).replace(/^[0-9A-F-]{20,}/i, "…")} · ${sheets.length} feuille(s)`];
  for (const sh of sheets) {
    const rows = sh.rows;
    out.push(`— Feuille « ${maskCell(sh.name)} » : ${rows.length} lignes, jusqu’à ${Math.max(0, ...rows.map((r) => r.length))} colonnes`);
    const isPlain = (r) => !r.some((c) => /\d/.test(String(c ?? "")));
    const show = new Set();
    rows.forEach((r, i) => { if (i < 25 || (isPlain(r) && r.some((c) => c !== ""))) { for (let k = i; k < Math.min(rows.length, i + (isPlain(r) ? 4 : 1)); k++) show.add(k); } });
    for (let k = 0; k < 6; k++) show.add(Math.floor((rows.length * (k + 1)) / 7));
    let last = -1, shown = 0;
    for (const i of [...show].sort((a, b) => a - b)) {
      if (shown > 160) { out.push("…"); break; }
      if (i !== last + 1) out.push("   …");
      const r = rows[i];
      out.push(`${String(i + 1).padStart(5)}: ${r.map((c) => (isPlain(r) ? String(c ?? "").slice(0, 40) : maskCell(c))).join(" | ")}`);
      last = i; shown++;
    }
  }
  for (const r of results) {
    const d = r.diag || {};
    out.push(`→ partie « ${maskCell(r.sheet)} » : ${r.tx.length} opérations, ${r.skipped} lignes ignorées ${JSON.stringify(d.why || {})}, en-tête ligne ${d.header}, colonnes ${JSON.stringify(d.map ? { date: d.map.d, libellé: d.map.l1, montant: d.map.a, débit: d.map.deb, crédit: d.map.cre, solde: d.map.bal, mode: d.map.mode } : {})}`);
  }
  return out.join("\n");
}
