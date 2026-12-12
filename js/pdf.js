// Lecture des relevés en PDF (Caisse d'Épargne, Revolut…), entièrement dans le téléphone.
// pdf.js (Mozilla) extrait le texte avec sa position ; on reconstruit les lignes et les colonnes Débit / Crédit.
import { norm } from "./util.js";
import { parseAmount } from "./parse.js";
import { maskCell } from "./importer.js";

export const isPdf = (buf) => { const b = new Uint8Array(buf.slice(0, 5)); return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; };

/** Ouvre un PDF et renvoie, page par page, les morceaux de texte avec leur position. */
async function pdfPages(buf) {
  // Promise.withResolvers manque sur les iPhone pas à jour (avant iOS 17.4) : pdf.js en a besoin
  if (!Promise.withResolvers) Promise.withResolvers = function () { let resolve, reject; const promise = new this((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
  let pdfjs;
  try { pdfjs = await import("./vendor/pdf.min.mjs"); }
  catch (e) { throw new Error("Le lecteur de PDF n’a pas pu se charger (" + (e && e.message) + "). Mets ton iPhone à jour ou recharge l’app."); }
  if (typeof window !== "undefined") pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
  let doc;
  try { doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise; }
  catch (e) {
    if (e && e.name === "PasswordException") throw new Error("Ce PDF est protégé par un mot de passe.");
    throw new Error("Ce PDF n’a pas pu être ouvert (" + ((e && (e.name + " : " + e.message)) || e) + ").");
  }
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    pages.push(tc.items.filter((it) => it.str && it.str.trim()).map((it) => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: Math.abs(it.transform[3]) || 9 })));
  }
  return pages;
}
/** Le texte d'un PDF, ligne par ligne (factures). */
export async function pdfText(buf) { return (await pdfPages(buf)).map(toLines).flat().map((l) => l.text).join("\n"); }

/** Lit un PDF et renvoie, comme analyse(), un résultat par compte trouvé. */
export async function readPdf(buf, fileName = "") {
  const pages = await pdfPages(buf);
  // tableau d'amortissement d'un prêt (Caisse d'Épargne…) : pas un relevé
  const loan = analyseLoanTable(pages);
  if (loan) { const r = []; r.loan = loan; r.diag = `PDF « tableau d’amortissement » : ${loan.rows.length} échéances`; return r; }
  return analysePdf(pages, fileName);
}

/** Tableau d'amortissement : montant, taux, durée, mensualité, et le capital restant dû de chaque échéance. null si ce n'en est pas un. */
export function analyseLoanTable(pages) {
  const lines = pages.map(toLines).flat();
  const text = lines.map((l) => l.text).join("\n");
  const N = norm(text);
  if (!/AMORTISSEMENT/.test(N) || !/MONTANT DU PRET/.test(N)) return null;
  const amt = (re) => { const m = text.match(re); return m ? parseAmount(m[1]) : NaN; };
  const amount = amt(/Montant du pr[êe]t\s*:?\s*([\d\s  .]+,\d{2})/i);
  const rate = amt(/Taux d.int[ée]r[êe]t\s*:?\s*([\d\s]+,\d+)\s*%/i);
  const months = +((text.match(/Dur[ée]e totale\s*:?\s*(\d+)\s*mois/i) || [])[1] || 0);
  const day = +((text.match(/Quanti[èe]me\s*:?\s*(\d{1,2})/i) || [])[1] || 0);
  // nom du prêt : la ligne juste au-dessus de « Montant du prêt »
  const iM = lines.findIndex((l) => /MONTANT DU PRET/.test(norm(l.text)));
  const name = iM > 0 && !/:/.test(lines[iM - 1].text) && lines[iM - 1].text.length < 40 ? lines[iM - 1].text.trim() : "";
  const rows = [];
  for (const l of lines) {
    const t = l.toks.map((x) => x.s);
    if (t.length < 4 || !/^\d{1,3}$/.test(t[0]) || !t.slice(1).every((x) => isAmount(x))) continue;
    const v = t.slice(1).map((x) => parseAmount(x.replace("−", "-")));
    const n = +t[0];
    if (n !== rows.length + 1) continue;
    rows.push({ pay: v[0], cap: v[1], int: v[2], crd: v[v.length - 1] });
  }
  if (!(amount > 0) || rows.length < 2) return null;
  return { name, amount, rate: isNaN(rate) ? 0 : rate, months: months || rows.length, day, payment: rows[0].pay, rows };
}

// ------------------------------------------------------------------ analyse (testable sans pdf.js)
const MONTHS_FR = { JANV: 1, JANVIER: 1, FEVR: 2, FEV: 2, FEVRIER: 2, MARS: 3, AVR: 4, AVRIL: 4, MAI: 5, JUIN: 6, JUIL: 7, JUILLET: 7, AOUT: 8, SEPT: 9, SEPTEMBRE: 9, OCT: 10, OCTOBRE: 10, NOV: 11, NOVEMBRE: 11, DEC: 12, DECEMBRE: 12,
  JAN: 1, JANUARY: 1, FEB: 2, FEBRUARY: 2, MAR: 3, MARCH: 3, APR: 4, APRIL: 4, MAY: 5, JUN: 6, JUNE: 6, JUL: 7, JULY: 7, AUG: 8, AUGUST: 8, SEP: 9, SEPTEMBER: 9, OCTOBER: 10, NOVEMBER: 11, DECEMBER: 12 };
const AMOUNT_RE = /^[+\-−]?\s?\d{1,3}(?:[\s  .]?\d{3})*,\d{2}(?:\s?€)?$|^[+\-−]?\s?€?\d{1,3}(?:,?\d{3})*\.\d{2}(?:\s?€)?$/;
const isAmount = (s) => AMOUNT_RE.test(s.trim());
const ACC_RE = /\b(COMPTE|LIVRET|LIV|LDDS?|LEP|PEL|CEL|EPARGNE|PARTS SOCIALES|PRET|ASSURANCE VIE|PEA)\b[^|]{0,60}?(?:-\s*)?\bN\s?°?\s*:?\s*((?:\d+ ){0,3}\d{8,})/;
const pad = (n) => String(n).padStart(2, "0");

/** Date en début de texte : 12/11, 12/11/2026, 12.11.26, 3 nov. 2026, Nov 3, 2026. */
function leadDate(text) {
  let m = text.match(/^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?(?!\d)/);
  if (m && +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12) return { d: +m[1], m: +m[2], y: m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null, len: m[0].length };
  const n = norm(text);
  m = n.match(/^(\d{1,2})\s+([A-Z]+)\.?\s+(\d{4})/);
  if (m && MONTHS_FR[m[2]]) return { d: +m[1], m: MONTHS_FR[m[2]], y: +m[3], len: m[0].length };
  m = n.match(/^([A-Z]+)\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && MONTHS_FR[m[1]]) return { d: +m[2], m: MONTHS_FR[m[1]], y: +m[3], len: m[0].length };
  return null;
}

/** Regroupe les morceaux de texte en lignes (même hauteur), puis colle les morceaux voisins. */
export function toLines(items) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of sorted) {
    const l = lines.find((x) => Math.abs(x.y - it.y) <= Math.max(2.5, it.h * 0.35));
    if (l) l.items.push(it); else lines.push({ y: it.y, h: it.h, items: [it] });
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x);
    const toks = [];
    for (const it of l.items) {
      const last = toks[toks.length - 1];
      const gap = last ? it.x - (last.x + last.w) : 99;
      if (last && /^[+\-−]$/.test(last.s.trim()) && isAmount(it.s) && gap < it.h * 1.2) { last.s = last.s.trim() + it.s; last.w = it.x + it.w - last.x; }
      else if (last && gap < Math.max(1.2, it.h * 0.18)) { last.s += it.s; last.w = it.x + it.w - last.x; }
      else if (last && gap < it.h * 0.6 && !(isAmount(it.s) || isAmount(last.s))) { last.s += " " + it.s; last.w = it.x + it.w - last.x; }
      else toks.push({ ...it });
    }
    l.toks = toks.map((t) => ({ ...t, s: t.s.replace(/\s+/g, " ").trim(), cx: t.x + t.w / 2, r: t.x + t.w })).filter((t) => t.s);
    l.text = l.toks.map((t) => t.s).join(" ");
  }
  return lines.sort((a, b) => b.y - a.y);
}

/** Structure du PDF, sans données personnelles : mots masqués (sauf mots du relevé), chiffres → 9, position x des morceaux. */
function pdfDiag(allLines, sections, fileName) {
  const out = [`PDF « ${String(fileName).replace(/[0-9a-f-]{20,}/gi, "…").slice(-40)} » : ${allLines.length} page(s)`];
  let n = 0;
  allLines.forEach((lines, p) => {
    out.push(`— page ${p + 1} (${lines.length} lignes)`);
    for (const l of lines) {
      if (++n > 260) return;
      out.push(l.toks.map((t) => `${maskCell(t.s)}@${Math.round(t.x)}`).join("  "));
    }
  });
  for (const s of sections) out.push(`→ section « ${maskCell(s.title)} » n°${s.ident ? s.ident.length + " chiffres" : "?"} : ${s.tx.length} opérations, ${s.balances.length} soldes ${JSON.stringify(s.balances.map((b) => b.date))}`);
  return out.join("\n");
}

export function analysePdf(pages, fileName = "") {
  const allLines = pages.map(toLines);
  const fullText = norm(allLines.flat().map((l) => l.text).join("\n"));
  if (fullText.replace(/\s/g, "").length < 20) throw new Error("Ce PDF ne contient pas de texte (c’est sans doute une image scannée).");
  const bank = /CAISSE D.?EPARGNE/.test(fullText) ? "Caisse d’Épargne" : /REVOLUT/.test(fullText) ? "Revolut" : /CREDIT AGRICOLE/.test(fullText) ? "Crédit Agricole"
    : /\bLCL\b|CREDIT LYONNAIS/.test(fullText) ? "LCL" : "";
  // fin de période : « au 30/11/2026 », sinon la date complète la plus récente
  const full = [...fullText.matchAll(/(\d{2})[/.](\d{2})[/.](\d{4})/g)].map((m) => `${m[3]}-${m[2]}-${m[1]}`).filter((d) => d >= "2000" && d <= "2100").sort();
  let au = [...fullText.matchAll(/RELEVE[^\n]{0,40}?\bAU\s+(\d{2})[/.](\d{2})[/.](\d{4})/g)].map((m) => `${m[3]}-${m[2]}-${m[1]}`).sort();
  if (!au.length) au = [...fullText.matchAll(/\bAU\s+(\d{2})[/.](\d{2})[/.](\d{4})/g)].map((m) => `${m[3]}-${m[2]}-${m[1]}`).sort();
  const end = au.length ? au[au.length - 1] : full.length ? full[full.length - 1] : new Date().toISOString().slice(0, 10);
  const endT = Date.parse(end);
  const toIso = (dt) => {
    let y = dt.y;
    if (!y) { y = +end.slice(0, 4); if (Date.parse(`${y}-${pad(dt.m)}-${pad(dt.d)}`) > endT + 20 * 864e5) y--; }
    return `${y}-${pad(dt.m)}-${pad(dt.d)}`;
  };

  const sections = [], synth = new Map();
  let sec = null, cols = null, last = null, lastLine = null;
  const newSection = (title, ident) => { sec = { title, ident, tx: [], balances: [] }; sections.push(sec); last = null; };
  for (const lines of allLines) {
    last = null; lastLine = null;
    for (const l of lines) {
      const n = norm(l.text);
      // nouveau compte dans le relevé
      const acc = n.match(ACC_RE);
      if (acc) {
        // le numéro du compte = le dernier groupe de chiffres (« 12345 00001 04000000000 » → 04000000000)
        const ident = acc[2].trim().split(/\s+/).pop();
        const title = (acc[1] + " " + n.slice(acc.index + acc[0].length - acc[2].length - 4, acc.index)).trim();
        // tableau « synthèse de vos comptes » : un solde par compte, sans changer de section
        if (/SOLDE AU/.test(n)) {
          const am = l.toks.filter((t) => isAmount(t.s)).pop(), dm = n.match(/SOLDE AU (\d{2}) ?\/ ?(\d{2}) ?\/ ?(\d{2}) ?(\d{2})/);
          if (am) synth.set(ident, { title: n.slice(acc.index, acc.index + 60), date: dm ? `${dm[3]}${dm[4]}-${dm[2]}-${dm[1]}` : end, bal: parseAmount(am.s.replace(/^−/, "-")) });
          continue;
        }
        const known = sections.find((x) => x.ident === ident);
        if (known) { sec = known; last = null; }
        else if (!sec || (sec.ident && sec.ident !== ident) || sec.tx.length) newSection(n.slice(acc.index, acc.index + 80), ident);
        else { sec.ident = ident; sec.title = n.slice(acc.index, acc.index + 80); }
        void title; continue;
      }
      // en-tête de colonnes
      if (/(DEBIT|SORTANT|MONEY OUT|RETRAIT)/.test(n) && /(CREDIT|ENTRANT|MONEY IN|DEPOT)/.test(n)) {
        const f = (re) => { const t = l.toks.find((t) => re.test(norm(t.s))); return t ? t.cx : null; };
        cols = { deb: f(/DEBIT|SORTANT|MONEY OUT|RETRAIT/), cre: f(/CREDIT|ENTRANT|MONEY IN|DEPOT/), bal: f(/^(SOLDE|BALANCE)$/) };
        last = null; continue;
      }
      if (!sec) newSection("", "");
      const amounts = l.toks.filter((t) => isAmount(t.s) && !(cols && cols.bal != null && Math.abs(t.cx - cols.bal) < Math.min(Math.abs(t.cx - (cols.cre ?? 1e9)), Math.abs(t.cx - (cols.deb ?? 1e9)))));
      const sign = (t) => {
        if (/^[\-−]/.test(t.s)) return -1;
        if (/^\+/.test(t.s)) return 1;
        if (cols && cols.deb != null && cols.cre != null) return Math.abs(t.cx - cols.cre) < Math.abs(t.cx - cols.deb) ? 1 : -1;
        return -1;
      };
      const dt = leadDate(l.text);
      // solde
      if (!dt && /SOLDE|BALANCE/.test(n) && !/PRECEDENT|ANCIEN|DEBUT|OPENING|INITIAL/.test(n) && amounts.length) {
        const t = amounts[amounts.length - 1];
        const dm = n.replace(/(\d) ?\/ ?(\d)/g, "$1/$2").replace(/(\/\d{2}) (\d{2})\b/, "$1$2").match(/(\d{2})[/.](\d{2})[/.](\d{4})/);
        let v = Math.abs(parseAmount(t.s));
        if (/DEBITEUR/.test(n) || /^[\-−]/.test(t.s) || (!/CREDITEUR/.test(n) && cols && cols.deb != null && cols.cre != null && sign(t) < 0)) v = -v;
        const opening = !sec.tx.length;
        sec.balances.push({ date: dm ? `${dm[3]}-${dm[2]}-${dm[1]}` : opening ? "0000" : end, bal: v, k: sec.balances.length });
        last = null; continue;
      }
      if (dt) {
        if (!amounts.length) { last = null; continue; }
        const t = amounts[amounts.length - 1];
        // libellé : ce qui suit la (ou les) date(s), sans les montants
        let label = l.toks.filter((x) => !amounts.includes(x) && !isAmount(x.s)).map((x) => x.s).join(" ");
        label = label.slice(dt.len).trim();
        const dv = leadDate(label); if (dv) label = label.slice(dv.len).trim();         // date de valeur
        label = label.replace(/\s+\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?$/, "").replace(/\s+DU$/i, "").trim();     // date de valeur en fin de ligne
        if (/^(TOTAL|SOLDE)/.test(norm(label))) { last = null; continue; }
        const a = Math.round(Math.abs(parseAmount(t.s)) * 100) / 100 * sign(t);
        if (!a) continue;
        const bt = cols && cols.bal != null ? l.toks.filter((x) => isAmount(x.s) && !amounts.includes(x)).pop() : null;
        if (bt && (!sec.lastBal || toIso(dt) >= sec.lastBal.date)) sec.lastBal = { date: toIso(dt), bal: parseAmount(bt.s.replace(/^[−]/, "-")) };
        last = { d: toIso(dt), l: label || "Opération", a, bankCat: "", _x: (l.toks.find((x) => x.x > l.toks[0].x + 1 && !isAmount(x.s)) || l.toks[0]).x, _n: 0 };
        sec.tx.push(last); lastLine = l; continue;
      }
      // suite du libellé sur la ligne d'en dessous
      // intertitres du relevé (VIREMENTS RECUS, PRELEVEMENTS, PAIEMENTS carte…) : pas un libellé
      if (!amounts.length && /^(VIREMENTS (RECUS|EMIS)|PRELEVEMENTS|PAIEMENTS|RETRAITS|CHEQUES|REMISES|AUTRES OPERATIONS|ECHEANCES|DEPOTS)\b/.test(n)) { last = null; continue; }
      if (last && !amounts.length && /^(-?\s*(REF|PROVENANCE|MANDAT)|VIREMENT (DE|VERS)|VIREMENT INSTANTANE|ENVOYE DEPUIS)/.test(n)) { lastLine = l; continue; }
      if (last && !amounts.length && last._n < 1 && lastLine && lastLine.y - l.y < l.h * 2.4 && l.toks[0].x >= last._x - 4 && !/TOTAL|SOLDE|PAGE \d/.test(n)) {
        last.l = (last.l + " " + l.text).slice(0, 120); last._n++; lastLine = l; continue;
      }
      last = null;
    }
  }
  for (const [ident, sy] of synth) if (!sections.some((x) => x.ident === ident)) sections.push({ title: sy.title, ident, tx: [], balances: [{ date: sy.date, bal: sy.bal, k: 0 }] });
  const out = sections.filter((s) => s.tx.length || s.balances.length || synth.has(s.ident)).filter((s) => s.tx.length || s.balances.length).map((s) => {
    const sy = synth.get(s.ident);
    let bal = s.balances.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.k - b.k)).pop() || s.lastBal || null;
    if (sy && (!bal || bal.date <= sy.date)) bal = { date: sy.date, bal: sy.bal };
    if (bal) bal = { date: bal.date === "0000" ? (s.tx[0] || {}).d || end : bal.date, bal: bal.bal };
    const isSav = /LIVRET|\bLIV\b|LDD|LEP|\bPEL\b|\bCEL\b|EPARGNE|PARTS SOCIALES|DURABLE/.test(s.title.replace(/CAISSE D.?EPARGNE/g, ""));
    const T = s.title.replace(/CAISSE D.?EPARGNE/g, "");
    const nm = /PARTS SOCIALES/.test(T) ? "Parts sociales" : /DURABLE|LDDS?\b/.test(T) ? "LDDS" : /LIVRET A\b/.test(T) ? "Livret A" : /\bLEP\b/.test(T) ? "LEP" : /\bPEL\b/.test(T) ? "PEL" : /LIVRET JEUNE/.test(T) ? "Livret Jeune" : "";
    return { name: nm ? `${nm}${bank ? " " + bank : ""}` : "", bank, ident: s.ident || (fileName.match(/\b(\d{11})\b/) || [])[1] || "", type: isSav ? "livret" : "courant",
      tx: s.tx.map(({ d, l, a, bankCat }) => ({ d, l, a, bankCat })), balance: bal, skipped: 0, sheet: "PDF", kind: s.title.replace(/[^A-Z ]/g, "").replace(/\s+/g, " ").trim().slice(0, 40) };
  });
  // « Autorisation de découvert permanent : 400 euros » (Caisse d'Épargne…)
  const od = fullText.match(/DECOUVERT (?:PERMANENT|AUTORISE)[^0-9]{0,20}(\d[\d ]*)(?:,\d\d)?\s*(?:EUROS?|€)/);
  if (od) { const c = out.find((r) => r.type === "courant"); if (c) c.overdraft = +od[1].replace(/\s/g, ""); }
  out.diag = pdfDiag(allLines, sections, fileName);
  if (!out.some((r) => r.tx.length)) { const e = new Error("Aucune opération trouvée dans ce PDF."); e.diag = out.diag; throw e; }
  return out;
}
