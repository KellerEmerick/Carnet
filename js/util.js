// Petits utilitaires (repris de Carnet : mêmes règles de texte, de dates et de montants)

export const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet",
  "août", "septembre", "octobre", "novembre", "décembre"];
export const MONTHS_S = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.",
  "août", "sept.", "oct.", "nov.", "déc."];
export const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/** Majuscules sans accents, espaces simplifiés. */
export function norm(s) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toUpperCase().replace(/\s+/g, " ").trim();
}

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Mot-clé trouvé comme mot entier dans un libellé normalisé. */
export function kwRe(kw) {
  return new RegExp("(^|[^A-Z0-9])" + escRe(norm(kw)) + "($|[^A-Z0-9])");
}

export function fmtEur(v, dec = 2) {
  v = Number(v) || 0;
  const neg = v < 0 && Math.abs(v).toFixed(dec) !== (0).toFixed(dec);
  let [ent, frac] = Math.abs(v).toFixed(dec).split(".");
  ent = ent.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (neg ? "−" : "") + ent + (frac ? "," + frac : "") + " €";
}
export const eur = (v) => fmtEur(v, 2);
export const eur0 = (v) => fmtEur(v, 0);
export const signedEur = (v, dec = 2) => (v > 0 ? "+" : "") + fmtEur(v, dec);

// ---- Dates au format AAAA-MM-JJ ----
const pad = (n) => String(n).padStart(2, "0");
export function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
export function dObj(s) { return new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); }
export function todayStr() { return iso(new Date()); }
export function addDays(s, n) { const d = dObj(s); d.setDate(d.getDate() + n); return iso(d); }
export function daysBetween(a, b) { return Math.round((dObj(b) - dObj(a)) / 86400000); }
export function shiftMonth(m, n) {
  let y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1 + n;
  y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12;
  return y + "-" + pad(mo + 1);
}
export function lastDayOf(m) { return +addDays(shiftMonth(m, 1) + "-01", -1).slice(8, 10); }
/** Même jour un autre mois, ramené au dernier jour si besoin (31 → 30, 28…). */
export function dayInMonth(m, day) { return m + "-" + pad(Math.min(day, lastDayOf(m))); }
export function monthLabel(m) { if (!m) return ""; return cap(MONTHS[+m.slice(5, 7) - 1]) + " " + m.slice(0, 4); }
export function fmtDate(d) { if (!d) return "—"; return d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4); }
export function longDate(s, withYear = false) {
  if (!s) return "—";
  const day = +s.slice(8, 10);
  return (day === 1 ? "1er" : day) + " " + MONTHS[+s.slice(5, 7) - 1] + (withYear ? " " + s.slice(0, 4) : "");
}
export function relDay(s) {
  if (!s) return "—";
  const t = todayStr(), n = daysBetween(t, s);
  if (n === 0) return "Aujourd’hui";
  if (n === -1) return "Hier";
  if (n === 1) return "Demain";
  const d = dObj(s);
  return cap(DAYS[d.getDay()]) + " " + longDate(s, s.slice(0, 4) !== t.slice(0, 4));
}
export function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
export function plural(n, w, pw) { return n + " " + (Math.abs(n) <= 1 ? w : (pw || w + "s")); }

export function median(arr) {
  if (!arr.length) return 0;
  const a = [...arr].sort((x, y) => x - y);
  return a[Math.floor(a.length / 2)];
}

const STOP_RE = /^(CB|CARTE|PRLV|PRELEVEMENT|SEPA|VIR|VIREMENT|FACTURE|PAIEMENT|ACHAT|DE|DU|LA|LE|LES|DES|ET|A|AU|RECU|EMIS|INST|INSTANTANE|X\d+|\d.*)$/;
const KEY_STOP = /^(CB|CARTE|PRLV|PRELEVEMENT|SEPA|VIR|VIREMENT|VIRT|FACTURE|PAIEMENT|ACHAT|DE|DU|DES|LA|LE|LES|ET|EN|AU|AUX|SAS|SARL|EURL|SA|SNC|FRANCE|WWW|COM|FR|INST|INSTANTANE)$/;

/** Nom du commerçant sans les références qui changent à chaque fois. */
export function merchantKey(label) {
  const words = (norm(label).match(/[A-Z][A-Z&']+/g) || []).filter((w) => w.length > 1 && !KEY_STOP.test(w));
  return words.slice(0, 2).join(" ") || norm(label).slice(0, 20);
}

/** Mot-clé proposé pour créer une règle à partir d'un libellé. */
export function suggestKeyword(label) {
  const words = norm(label).split(/[^A-Z0-9&.]+/).filter((w) => w.length > 1 && !STOP_RE.test(w));
  return words.slice(0, 2).join(" ") || norm(label).slice(0, 20);
}

/** Virement à une personne : « Virement à : JEAN PAUL MARIE MARTIN » → « Jean Martin » (prénom + nom, sans les seconds prénoms). */
const NOT_NAME = /^(DE|DU|DES|LA|LE|LES|ET|EN|AU|SCP|SARL|SAS|SDC|SA|EURL|LTD|DAC|INC|GMBH|BV|SALLE|BAIN|PAYMENT|GATEWAY|DIGITAL|COMPTE|JOINT|POCKET|FLEXIBLE|SAVINGS|VAULT|ACCOUNT|CASH|FUNDS|USD|EUR|CAD|CHF|GBP|TRY|PRZ|SPORT|MAGASIN|BOUTIQUE|ASSOCIATION|ASSO|CABINET|SOCIETE|STE|BANQUE|ASSURANCE|ASSURANCES|MUTUELLE|IMPOTS|TRESOR|PUBLIC)$/;
export function personLabel(label) {
  const m = String(label || "").match(/^\s*(?:VIR(?:EMENT)?(?:\s+(?:SEPA|INST(?:ANTANE)?|PERMANENT|RECU|EMIS))*(?:\s+(?:À|A|DE|VERS|POUR)(?=[\s:])\s*:?)?|Virement\s+(?:à|a|de|vers)\s*:?|To|From|Paiement\s+(?:Wero|re[çc]u|envoy[ée])(?:\s+(?:à|a|de|par))?\s*:?|WERO(?:\s+(?:DE|A|À)(?=\s))?)\s*:?\s*(.+)$/i);
  if (!m) return null;
  const toks = m[1].replace(/\s+\d.*$/, "").trim().split(/\s+/);
  if (toks.length < 2 || toks.length > 6 || !toks.every((w) => /^[\p{L}'-]+$/u.test(w))) return null;
  if (toks.some((w) => NOT_NAME.test(norm(w)))) return null;
  const cap = (w) => w.toLowerCase().replace(/(^|[-'])\p{L}/gu, (x) => x.toUpperCase());
  // « LUCIE D MERCI » : nom réduit à une initiale, le reste est un message
  if (toks[1].length === 1) return cap(toks[0]) + " " + toks[1].toUpperCase() + ".";
  return cap(toks[0]) + " " + cap(toks[toks.length - 1]);
}

/** Libellé lisible : « CB CARREFOUR MARKET 12/11 » → « Carrefour Market ». */
export function prettyLabel(label) {
  const p = personLabel(label);
  if (p) return p;
  const k = merchantKey(label);
  if (!k) return label;
  return k.toLowerCase().replace(/(^|[\s'&-])\p{L}/gu, (m) => m.toUpperCase());
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
