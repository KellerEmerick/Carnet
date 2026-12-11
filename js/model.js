// Tous les calculs : classement, import, paie, périodes, charges fixes, prévisionnel, budget, joint, patrimoine.
// Logique reprise de Carnet (mes_comptes.py) et adaptée au multi-comptes.
import {
  norm, uid, kwRe, todayStr, addDays, daysBetween, shiftMonth, dayInMonth, monthLabel, longDate,
  median, merchantKey, suggestKeyword, MONTHS_S,
} from "./util.js";
import { SAVE_REAL, NEUTRAL, PROFILES, EXCEPTIONAL } from "./defaults.js";
import { bankCategory } from "./importer.js";

const r2 = (x) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- classement
const ruleCache = new WeakMap();
function compiled(state) {
  let c = ruleCache.get(state.rules);
  if (!c) { c = state.rules.map((r) => [kwRe(r.kw), r.cat]); ruleCache.set(state.rules, c); }
  return c;
}
/**
 * Argent que je m'envoie à moi-même (Wero, virement, Revolut « To … ») : un transfert, pas une dépense.
 * Reconnu à mon prénom dans un libellé de virement. Avec « & » c'est le compte joint.
 */
const MOVE_WORDS = /\b(VIR|VIREMENT|VIRT|WERO|PAYLIB|LYDIA|TO|FROM|PAIEMENT ENVOYE PAR|TRANSFERT|TRANSFER|ENVOI|RECU DE|DE :|A :)\b/;
export function selfTransfer(state, label, amount = 0) {
  const me = state.profile && PROFILES[state.profile] && norm(PROFILES[state.profile].name);
  if (!me) return "";
  const L = norm(label);
  if (!new RegExp(`(^|[^A-Z])${me}([^A-Z]|$)`).test(L) || !MOVE_WORDS.test(L)) return "";
  if (L.includes("&")) return amount < 0 ? "versjoint" : "interne";
  return "interne";
}
/** Argent qui change de devise ou passe par une poche en dollars : jamais une dépense. */
export const FX_RX = /^(CHANGE (EN|VERS|DE) [A-Z]{3}\b|EXCHANGED? (TO|FROM)\b|A PARTIR DE [A-Z]{3}\b)|\bUSD FLEXIBLE\b|\b(TO|VERS) USD\b/;
export function categorize(state, label, amount, bankCat = "") {
  const L = norm(label), ids = new Set(state.categories.map((c) => c.id));
  if (ids.has("change") && FX_RX.test(L)) return "change";
  const self = selfTransfer(state, label, amount);
  if (self && ids.has(self)) return self;
  // « SCP » + gros montant = office notarial (ou huissier, avocat) : achat ponctuel
  if (ids.has("exceptionnel") && amount <= -500 && /(^|[^A-Z0-9])SCP([^A-Z0-9]|$)/.test(L)) return "exceptionnel";
  for (const [rx, c] of compiled(state)) if (ids.has(c) && rx.test(L) && !(c === "exceptionnel" && amount > -100)) return c;
  const g = bankCat && bankCategory(bankCat);
  if (g && ids.has(g)) return g;
  return amount > 0 ? "revenus" : "autre";
}
export function cat(state, id) {
  return state.categories.find((c) => c.id === id) || { id, name: "Non classé", color: "#8E8E93", budget: 0 };
}

/** Règle « ce commerçant va toujours dans cette catégorie », appliquée aux opérations déjà là. */
export function addRule(state, kw, c) {
  kw = norm(kw);
  if (!kw) return 0;
  state.rules = [{ kw, cat: c }, ...state.rules.filter((r) => r.kw !== kw)];
  const rx = kwRe(kw);
  let n = 0;
  for (const t of state.tx) if (rx.test(norm(t.l)) && t.c !== c && !t.m) { t.c = c; n++; }
  return n;
}
export function setCategory(state, t, c) { t.c = c; t.m = 1; }

// ---------------------------------------------------------------- comptes et soldes
export const accountsOf = (state, ...types) => state.accounts.filter((a) => types.includes(a.type) && !a.closed);
export const personalIds = (state) => new Set(accountsOf(state, "courant").map((a) => a.id));
export const txOf = (state, accId) => state.tx.filter((t) => t.acc === accId);

/** Solde d'un compte à la fin d'une date, à partir du dernier solde connu (relevé ou saisi). */
export function balanceAt(state, acc, date = todayStr()) {
  if (acc.type === "invest") return investValue(state, acc);
  if (acc.type === "credit" && acc.loan) { const ls = loanStatus(acc.loan, date); if (ls) return ls.crd; }
  const au = acc.auto && Number(acc.auto.amount) ? acc.auto : null;
  if (!acc.anchor && !au) return null;
  let b = acc.anchor ? acc.anchor.bal : 0;
  if (au) b += autoCount(au, acc.anchor ? acc.anchor.date : "", date) * Number(au.amount);
  if (!acc.anchor) return r2(b);
  for (const t of state.tx) {
    if (t.acc !== acc.id) continue;
    // Saisie à la main / Apple Pay faite après avoir indiqué le solde : comptée même si elle est datée du même jour
    const after = t.d > acc.anchor.date || (t.d === acc.anchor.date && t.at && acc.anchor.at && t.at > acc.anchor.at);
    if (after && t.d <= date) b += t.a;
    else if (t.d <= acc.anchor.date && t.d > date) b -= t.a;
  }
  return r2(b);
}

/** Nombre de versements automatiques (le jour J de chaque mois) passés après « after » et jusqu'à « date ». */
export function autoCount(au, after, date) {
  const start = after > (au.from || "") ? after : au.from || after;
  if (!start || date <= start) return 0;
  const day = String(Math.min(28, Math.max(1, Number(au.day) || 1))).padStart(2, "0");
  let n = 0;
  for (let m = start.slice(0, 7); m <= date.slice(0, 7); m = shiftMonth(m, 1)) {
    const d = m + "-" + day;
    if (d > start && d <= date) n++;
  }
  return n;
}

export function investValue(state, acc) {
  const ps = state.positions.filter((p) => p.acc === acc.id);
  if (!ps.length) return acc.anchor ? acc.anchor.bal : 0;
  return r2(ps.reduce((s, p) => s + (Number(p.qty) || 0) * (Number(p.price) || 0), 0));
}

// ---------------------------------------------------------------- import
const txKey = (t) => t.d + "|" + t.a.toFixed(2) + "|" + norm(t.l);

/** Trouve le compte d'un relevé (identifiant déjà vu) ; null = demander à l'utilisateur. */
export function matchAccount(state, res) {
  if (res.ident) {
    const a = state.accounts.find((x) => (x.match || []).includes(res.ident));
    if (a) return a;
  }
  return null;
}

export function createAccount(state, { name, type = "courant", bank = "", ident = "" }) {
  const a = { id: uid(), name, type, bank, match: ident ? [ident] : [], anchor: null };
  state.accounts.push(a);
  return a;
}

/**
 * Ajoute les opérations d'un relevé à un compte.
 * - doublons ignorés (on peut réimporter un relevé qui chevauche le précédent) ;
 * - les dépenses saisies à la main ou venues d'Apple Pay sont remplacées par la vraie opération ;
 * - les dépenses prévues correspondantes sont retirées.
 */
export function importTx(state, acc, res) {
  if (res.ident && !(acc.match || []).includes(res.ident)) (acc.match = acc.match || []).push(res.ident);
  if (res.bank && !acc.bank) acc.bank = res.bank;
  acc.importedAt = todayStr();
  const have = {};
  for (const t of state.tx) if (t.acc === acc.id && t.src === "import") have[txKey(t)] = (have[txKey(t)] || 0) + 1;
  const seen = {};
  let added = 0, dup = 0, replaced = 0, plannedDone = 0;
  const fresh = [];
  for (const x of [...res.tx].sort((a, b) => (a.d < b.d ? -1 : 1))) {
    const k = txKey(x);
    seen[k] = (seen[k] || 0) + 1;
    if (seen[k] <= (have[k] || 0)) { dup++; continue; }
    const t = { id: uid(), acc: acc.id, d: x.d, l: x.l, a: x.a, c: categorize(state, x.l, x.a, x.bankCat), src: "import" };
    // Une dépense notée à la main / Apple Pay : même montant, date proche → on la remplace
    if (t.a < 0) {
      const i = state.tx.findIndex((m) => (m.src === "main" || m.src === "applepay") && !m.done &&
        (m.acc === acc.id || !m.acc) && Math.abs(m.a - t.a) < 0.01 && daysBetween(m.d, t.d) >= -2 && daysBetween(m.d, t.d) <= 6);
      if (i >= 0) {
        const m = state.tx[i];
        if (m.c && m.c !== "autre") { t.c = m.c; t.m = 1; }
        if (m.src === "applepay" && m.c && m.c !== "autre") addRule(state, suggestKeyword(t.l), m.c);
        state.tx.splice(i, 1);
        replaced++;
      }
      const p = matchPlanned(state, t);
      if (p >= 0) { state.planned.splice(p, 1); plannedDone++; }
    }
    state.tx.push(t);
    fresh.push(t);
    added++;
  }
  if (res.balance && res.balance.date && (!acc.anchor || res.balance.date >= acc.anchor.date)) {
    acc.anchor = { date: res.balance.date, bal: res.balance.bal, src: "relevé", at: Date.now() };
  }
  checkReimb(state, fresh);
  acc.lastImport = res.tx.reduce((m, t) => (t.d > m ? t.d : m), acc.lastImport || "");
  return { added, dup, replaced, plannedDone, fresh };
}

function matchPlanned(state, t) {
  return state.planned.findIndex((p) => Math.abs(Math.abs(p.a) - Math.abs(t.a)) <= Math.max(1, Math.abs(p.a) * 0.05) &&
    Math.abs(daysBetween(p.d, t.d)) <= 10);
}

/** Virements entre deux comptes courants à soi : même montant, signes opposés, à 3 jours près. */
export function linkInternal(state) {
  const ids = personalIds(state);
  const pos = state.tx.filter((t) => ids.has(t.acc) && t.a > 0 && !NEUTRAL.includes(t.c) && t.src === "import");
  let n = 0;
  for (const t of state.tx) {
    if (!ids.has(t.acc) || t.a >= 0 || NEUTRAL.includes(t.c) || t.src !== "import") continue;
    const o = pos.find((p) => p.acc !== t.acc && !NEUTRAL.includes(p.c) && Math.abs(p.a + t.a) < 0.01 && Math.abs(daysBetween(t.d, p.d)) <= 3);
    if (o) { t.c = "interne"; o.c = "interne"; n++; }
  }
  return n;
}

/** Dépense ajoutée à la main (ou par le raccourci Apple Pay). */
export function addManual(state, { d = todayStr(), l, a, c, acc, src = "main" }) {
  const accId = acc || (accountsOf(state, "courant")[0] || {}).id || null;
  const t = { id: uid(), acc: accId, d, l, a: -Math.abs(a), c: c || categorize(state, l, -1), src, m: c ? 1 : 0, at: Date.now() };
  state.tx.push(t);
  const p = matchPlanned(state, t);
  if (p >= 0) state.planned.splice(p, 1);
  return t;
}

// ---------------------------------------------------------------- paie et périodes
function personalTx(state) {
  const ids = personalIds(state);
  return state.tx.filter((t) => ids.has(t.acc)).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
}

export function salaryInfo(state, allt = personalTx(state)) {
  let kw = (state.pay.kw || "").trim(), auto = false;
  if (!kw) {
    const g = {};
    for (const t of allt) {
      if (t.a < 300 || [...SAVE_REAL, "interne", "change", "aides"].includes(t.c)) continue;
      const k = suggestKeyword(t.l);
      if (!k) continue;
      const x = (g[k] = g[k] || { m: new Set(), sum: 0 });
      x.m.add(t.d.slice(0, 7)); x.sum += t.a;
    }
    let best = null;
    for (const [k, x] of Object.entries(g)) {
      const n = x.m.size;
      if (n >= 2 && (!best || n > best[1] || (n === best[1] && x.sum > best[2]))) best = [k, n, x.sum];
    }
    if (best) { kw = best[0]; auto = true; }
  }
  if (!kw) return { kw: "", auto: false, tx: [] };
  const rx = kwRe(kw);
  let tx = allt.filter((t) => t.a > 0 && !NEUTRAL.includes(t.c) && t.c !== "aides" && rx.test(norm(t.l)));
  if (tx.length) { const med = median(tx.map((t) => t.a)); tx = tx.filter((t) => t.a >= med * 0.5); }
  return { kw, auto, tx, amount: tx.length ? median(tx.map((t) => t.a)) : 0 };
}

/** Débuts de période (jours de paie), du plus ancien au plus récent, prolongés jusqu'à aujourd'hui. */
export function payStarts(state, today = todayStr()) {
  const allt = personalTx(state);
  const first = allt.length ? allt[0].d : today;
  const mode = state.pay.mode;
  const starts = [];
  if (mode === "mois") {
    for (let m = first.slice(0, 7); m <= shiftMonth(today.slice(0, 7), 1); m = shiftMonth(m, 1)) starts.push({ d: m + "-01", real: true });
    return starts;
  }
  const sal = salaryInfo(state, allt);
  if (mode === "fixe") {
    const day = +state.pay.day || 1;
    for (let m = shiftMonth(first.slice(0, 7), -1); m <= shiftMonth(today.slice(0, 7), 1); m = shiftMonth(m, 1)) {
      const fixed = dayInMonth(m, day);
      // Paie réellement reçue un peu avant (week-end, jour férié) : on prend la vraie date
      const real = sal.tx.find((t) => daysBetween(t.d, fixed) >= -2 && daysBetween(t.d, fixed) <= 5);
      starts.push({ d: real ? real.d : fixed, real: !!real });
    }
    return starts.filter((s, i) => i === starts.length - 1 || starts[i + 1].d > first);
  }
  // auto : la paie repérée dans les relevés
  for (const t of sal.tx) if (!starts.length || daysBetween(starts[starts.length - 1].d, t.d) >= 20) starts.push({ d: t.d, real: true });
  if (!starts.length) return payStarts({ ...state, pay: { ...state.pay, mode: "mois" } }, today);
  const gaps = starts.slice(1).map((s, i) => daysBetween(starts[i].d, s.d));
  const day = median(starts.slice(-4).map((s) => +s.d.slice(8, 10)));
  while (starts[starts.length - 1].d <= today || starts.length < 2) {
    const last = starts[starts.length - 1].d;
    let next = dayInMonth(shiftMonth(last.slice(0, 7), 1), day);
    if (daysBetween(last, next) < 20) next = addDays(last, gaps.length ? median(gaps) : 30);
    starts.push({ d: next, real: false });
  }
  return starts;
}

export function periods(state, today = todayStr()) {
  const st = payStarts(state, today);
  return st.slice(0, -1).map((s, i) => {
    const end = addDays(st[i + 1].d, -1), mm = addDays(s.d, 15).slice(0, 7);
    return { id: s.d, start: s.d, end, next: st[i + 1].d, realStart: s.real, nextReal: st[i + 1].real, title: monthLabel(mm), short: MONTHS_S[+mm.slice(5, 7) - 1] };
  });
}
/** Mois calendaires (du 1er au dernier jour) : la base des stats et des bilans. */
export function months(state, today = todayStr()) {
  return periods({ ...state, pay: { ...state.pay, mode: "mois" } }, today);
}
export function currentMonth(state, today = todayStr()) {
  const ps = months(state, today);
  return ps.find((p) => p.start <= today && p.end >= today) || ps[ps.length - 1];
}
export function currentPeriod(state, today = todayStr()) {
  const ps = periods(state, today);
  return ps.find((p) => p.start <= today && p.end >= today) || ps[ps.length - 1];
}

// ---------------------------------------------------------------- dépenses d'une période
export function isIncome(state, t) {
  if (t.a <= 0) return false;
  if (["revenus", "aides", "autre"].includes(t.c)) return true;
  return t.a >= 1000;   // petit remboursement dans une catégorie de dépense : diminue la dépense
}

/** Opérations perso d'une période qui comptent dans le budget (hors virements internes et épargne). */
export function periodOps(state, p, until) {
  const ids = personalIds(state);
  return state.tx.filter((t) => ids.has(t.acc) && t.d >= p.start && t.d <= (until || p.end) && !NEUTRAL.includes(t.c) && t.c !== "dd");
}

export function totals(state, p, until) {
  let inc = 0, out = 0, sav = 0, exc = 0;
  const byCat = {};
  for (const t of periodOps(state, p, until)) {
    if (SAVE_REAL.includes(t.c)) { sav -= t.a; continue; }
    if (EXCEPTIONAL.includes(t.c)) { exc -= t.a; continue; }
    if (isIncome(state, t)) { inc += t.a; continue; }
    out -= t.a;
    byCat[t.c] = (byCat[t.c] || 0) - t.a;
  }
  return { inc: r2(inc), out: r2(out), sav: r2(sav), exc: r2(exc), byCat };
}

// ---------------------------------------------------------------- charges fixes (reprise de Carnet)
export function recurring(state, today = todayStr(), days = 190) {
  return applyFixedEdits(state, detectRecurring(state, today, days), today);
}
/** Charges fixes modifiées à la main (montant, jour, nom) et ajoutées à la main (« tous les mois »). */
function applyFixedEdits(state, list, today) {
  const ed = (state.fixed && state.fixed.edit) || {};
  const out = list.map((f) => {
    const e = ed[f.key];
    if (!e) return f;
    const g = { ...f, edited: true };
    if (e.name) g.name = e.name;
    if (e.c) g.c = e.c;
    if (e.amount != null) { g.amount = r2(Math.abs(e.amount)); g.perMonth = f.rhythm === "chaque semaine" ? r2(g.amount * 52 / 12) : g.amount; }
    if (e.day && f.rhythm === "chaque mois") { g.day = e.day; g.next = dayInMonth(f.next.slice(0, 7), e.day); }
    return g;
  });
  for (const c of (state.fixed && state.fixed.custom) || []) {
    const m = today.slice(0, 7);
    let next = dayInMonth(m, c.day);
    if (next < today) next = dayInMonth(shiftMonth(m, 1), c.day);
    out.push({ key: "custom:" + c.id, custom: true, name: c.name, label: c.name, c: c.c || "autre", pos: !!c.pos, amount: r2(Math.abs(c.amount)),
      perMonth: r2(Math.abs(c.amount)), rhythm: "chaque mois", day: c.day, last: dayInMonth(shiftMonth(next.slice(0, 7), -1), c.day), next, n: 0 });
  }
  return out.sort((a, b) => b.perMonth - a.perMonth);
}
function detectRecurring(state, today, days) {
  const allt = personalTx(state).filter((t) => t.src === "import");
  if (!allt.length) return [];
  const last = allt[allt.length - 1].d > today ? allt[allt.length - 1].d : today;
  const start = addDays(last, -days);
  const groups = {};
  for (const t of allt) {
    if (t.d < start || ["interne", "change", "dd", ...SAVE_REAL].includes(t.c)) continue;
    const k = merchantKey(t.l) + "|" + (t.a > 0 ? "+" : "-");
    (groups[k] = groups[k] || []).push(t);
  }
  const out = [];
  for (const [gk, lst] of Object.entries(groups)) {
    const [key, sign] = gk.split("|"), pos = sign === "+";
    const clusters = [];
    for (const t of lst) {
      const c = clusters.find((c) => Math.abs(t.a - c.med) <= Math.max(1, Math.abs(c.med) * 0.2));
      if (c) { c.tx.push(t); c.med = median(c.tx.map((x) => x.a)); } else clusters.push({ med: t.a, tx: [t] });
    }
    for (const c of clusters) {
      const { tx, med } = c;
      const ckey = key + "|" + sign + Math.round(Math.abs(med));
      if (state.fixed.ignore.includes(ckey)) continue;
      const months = new Set(tx.map((t) => t.d.slice(0, 7)));
      const g = median(tx.slice(1).map((t, i) => daysBetween(tx[i].d, t.d)));
      const tol = pos ? 0.15 : 0.03;
      const exact = tx.filter((t) => Math.abs(t.a - med) <= Math.max(0.5, Math.abs(med) * tol)).length >= 0.75 * tx.length;
      let rhythm = null, perMonth = 0;
      if (tx.length >= 10 && g >= 5 && g <= 9 && exact) { rhythm = "chaque semaine"; perMonth = Math.abs(med) * 52 / 12; }
      else if (months.size >= 2 && g >= 24 && g <= 38 && tx.length <= months.size + 1 && exact) { rhythm = "chaque mois"; perMonth = Math.abs(med); }
      if (!rhythm) continue;
      const lt = tx[tx.length - 1];
      if (lt.d < addDays(last, rhythm === "chaque semaine" ? -21 : -75)) continue;   // arrêté
      const next = rhythm === "chaque semaine" ? addDays(lt.d, 7) : dayInMonth(shiftMonth(lt.d.slice(0, 7), 1), +lt.d.slice(8, 10));
      out.push({ key: ckey, name: key ? key.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase()) : lt.l, label: lt.l, c: lt.c,
        pos, amount: r2(Math.abs(med)), perMonth: r2(perMonth), rhythm, last: lt.d, next, n: tx.length });
    }
  }
  return out.sort((a, b) => b.perMonth - a.perMonth);
}

/** Prochaines dates d'une charge fixe jusqu'à une date. */
function occurrences(f, from, to) {
  const out = [];
  let d = f.next;
  for (let i = 0; i < 60 && d <= to; i++) {
    if (d > from) out.push(d);
    d = f.rhythm === "chaque semaine" ? addDays(d, 7) : dayInMonth(shiftMonth(d.slice(0, 7), 1), f.day || +f.last.slice(8, 10));
  }
  return out;
}

// ---------------------------------------------------------------- prévisionnel
/**
 * Combien il restera à la prochaine paie :
 * solde des comptes perso aujourd'hui + rentrées attendues − charges fixes à venir − dépenses prévues.
 */
export function forecast(state, today = todayStr()) {
  const p = currentPeriod(state, today);
  const accs = accountsOf(state, "courant");
  const missing = accs.filter((a) => !a.anchor).map((a) => a.name);
  const balance = r2(accs.reduce((s, a) => s + (balanceAt(state, a, today) || 0), 0));
  // découvert autorisé : « mon zéro, c'est −400 € »
  const overdraft = r2(accs.reduce((s, a) => s + (Number(a.overdraft) || 0), 0));
  const end = p ? p.end : addDays(today, 30);
  const sal = salaryInfo(state);
  const fixed = [];
  for (const f of recurring(state, today)) {
    // la paie elle-même ouvre la période suivante : on ne la compte pas
    if (f.pos && sal.kw && kwRe(sal.kw).test(norm(f.label))) continue;
    // déjà passée ce mois-ci (vue dans une saisie à la main / Apple Pay) ?
    for (const d of occurrences(f, today, end)) fixed.push({ ...f, d, a: f.pos ? f.amount : -f.amount });
  }
  fixed.sort((a, b) => (a.d < b.d ? -1 : 1));
  const planned = state.planned.filter((x) => x.d <= end).sort((a, b) => (a.d < b.d ? -1 : 1));
  const fixedSum = r2(fixed.reduce((s, f) => s + f.a, 0));
  const plannedSum = r2(planned.reduce((s, x) => s - x.a, 0)); // dépense prévue < 0, rentrée prévue > 0
  const left = r2(balance + overdraft + fixedSum - plannedSum);
  const daysLeft = Math.max(1, daysBetween(today, end) + 1);
  return { period: p, balance, overdraft, available: r2(balance + overdraft), missing, fixed, planned, fixedSum, plannedSum, left, daysLeft, perDay: r2(left / daysLeft), nextPay: p ? p.next : null, salary: sal };
}

// ---------------------------------------------------------------- budget par catégorie
export function budget(state, p, today = todayStr()) {
  const t = totals(state, p);
  // moyenne des 6 mois complets avant celui-ci : sert d'enveloppe quand aucun budget n'est fixé
  const prev = months(state, today).filter((x) => x.end < p.start).slice(-6);
  const avg = {};
  for (const x of prev) for (const [c, v] of Object.entries(totals(state, x).byCat)) avg[c] = (avg[c] || 0) + v / prev.length;
  const rows = state.categories.filter((c) => !["revenus", "aides", "interne", "change", "dd", ...SAVE_REAL, ...EXCEPTIONAL].includes(c.id))
    .map((c) => ({ ...c, spent: r2(t.byCat[c.id] || 0), budget: Number(c.budget) || 0, avg: Math.round(avg[c.id] || 0) }))
    .filter((c) => c.spent > 0 || c.budget > 0 || c.avg >= 10)
    .sort((a, b) => b.spent - a.spent);
  const span = daysBetween(p.start, p.end) + 1, gone = Math.min(span, Math.max(0, daysBetween(p.start, today) + 1));
  return { rows, totals: t, progress: gone / span };
}

// ---------------------------------------------------------------- compte joint
export function jointMonth(state, month = todayStr().slice(0, 7)) {
  const accs = accountsOf(state, "joint");
  const ids = new Set(accs.map((a) => a.id));
  const tx = state.tx.filter((t) => ids.has(t.acc) && t.d.slice(0, 7) === month).sort((a, b) => (a.d < b.d ? 1 : -1));
  const inn = r2(tx.filter((t) => t.a > 0).reduce((s, t) => s + t.a, 0));
  const spent = r2(-tx.filter((t) => t.a < 0).reduce((s, t) => s + t.a, 0));
  const bal = accs.length ? r2(accs.reduce((s, a) => s + (balanceAt(state, a) || 0), 0)) : null;
  const b = Number(state.joint.budget) || 0;
  // l'argent réel du joint : ce qui restait à la fin du mois d'avant + les versements du mois − les dépenses
  const first = month + "-01", before = addDays(first, -1);
  const last = todayStr().slice(0, 7) === month ? todayStr() : addDays(shiftMonth(month, 1) + "-01", -1);
  const at = (a, d) => (a.anchor || (a.auto && Number(a.auto.amount))) ? balanceAt(state, a, d) || 0
    : r2(state.tx.reduce((s, t) => s + (t.acc === a.id && t.d <= d ? t.a : 0), 0)); // sans solde connu : depuis la première opération
  const carry = r2(accs.reduce((s, a) => s + at(a, before), 0));
  const real = r2(accs.reduce((s, a) => s + at(a, last), 0));
  return { accs, tx, inn, spent, budget: b, carry, avail: r2(carry + inn), left: real, balance: bal, hasAnchor: accs.some((a) => a.anchor) };
}

// ---------------------------------------------------------------- patrimoine
export function netWorth(state) {
  // le patrimoine = l'argent mis de côté : pas les comptes courants ni le joint, ni les poches cachées (taxe foncière…)
  const rows = state.accounts.filter((a) => !a.closed && !a.hidden && !["courant", "joint"].includes(a.type)).map((a) => {
    let v = balanceAt(state, a);
    if (a.type === "credit") { const ls = a.loan && loanStatus(a.loan); v = ls ? -ls.crd : v == null ? null : -Math.abs(v); }
    return { acc: a, value: v };
  });
  const by = {};
  for (const r of rows) if (r.value != null) by[r.acc.type] = r2((by[r.acc.type] || 0) + r.value);
  // « Mes économies » : sans le prêt immo (il a sa propre rubrique)
  const net = r2(rows.reduce((s, r) => s + (r.acc.type === "credit" ? 0 : r.value || 0), 0));
  rows.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity)); // du plus gros au plus petit
  const locked = r2(rows.reduce((s, r) => s + (r.acc.type !== "credit" && isLocked(r.acc) ? r.value || 0 : 0), 0));
  return { rows, by, net, locked };
}
/** Épargne bloquée (assurance vie, PEL, PEE…) : choisi dans la fiche du compte, sinon deviné d'après le nom. */
export function isLocked(a) {
  if (a.locked != null) return !!a.locked;
  return /ASSURANCE VIE|\bPEL\b|\bPEE\b|\bPER\b|\bPERCO|PARTS SOCIALES|EPARGNE SALARIALE|COMPTE A TERME|\bCAT\b/.test(norm(a.name || ""));
}

/** Garde une photo du patrimoine chaque mois (pour la courbe). */
export function snapshot(state, today = todayStr()) {
  const nw = netWorth(state);
  state.history = state.history || {};
  state.history[today.slice(0, 7)] = { net: nw.net, by: nw.by };
}

/** Avancement d'un crédit à partir de ses caractéristiques (mensualité constante). */
/** Ma paie du mois : ce que j'ai touché, moins ce qui est parti depuis (dépenses + mis de côté). */
export function payCountdown(state, today = todayStr()) {
  const p = currentPeriod(state, today) || { start: today.slice(0, 8) + "01", end: today };
  const key = p.start, got = state.payIn && state.payIn[key];
  const t = totals(state, p, today);
  return { key, got: got || 0, set: got != null, spent: t.out, saved: Math.max(0, t.sav), left: r2((got || 0) - t.out - t.exc - Math.max(0, t.sav)), period: p };
}

/** Un prêt saisi à la main : mensualité (calculée ou donnée) et restant dû de chaque échéance. */
export function loanPart({ name = "", amount, rate = 0, months, start = "", payFixed = 0 }) {
  amount = Number(amount) || 0; months = Number(months) || 0; rate = Number(rate) || 0;
  const i = rate / 100 / 12;
  const pay = payFixed || (months ? (i ? (amount * i) / (1 - Math.pow(1 + i, -months)) : amount / months) : 0);
  const crd = []; let c = amount;
  for (let k = 0; k < months; k++) { c = Math.max(0, c * (1 + i) - pay); crd.push(r2(k === months - 1 && !payFixed ? 0 : c)); }
  const p = { name, amount, rate, months, start, payment: r2(pay), calc: crd, total: r2(pay * months) };
  if (payFixed) p.payFixed = payFixed;
  return p;
}

/** Prêt en plusieurs parties (ex. prêt principal + prêt à taux réduit), lues dans les tableaux d'amortissement de la banque. */
function partsStatus(parts, today) {
  const st = parts.filter((p) => p.amount && p.start).map((p) => {
    const months = p.months || (p.crd || p.calc || []).length;
    const n = Math.max(0, Math.min(months, (+today.slice(0, 4) - +p.start.slice(0, 4)) * 12 + (+today.slice(5, 7) - +p.start.slice(5, 7)) + (+today.slice(8, 10) >= +p.start.slice(8, 10) ? 1 : 0)));
    const tab = p.crd || p.calc || [];
    const crd = n ? Number(tab[n - 1] ?? 0) : p.amount;
    const pay = Number(p.payment) || 0;
    return { name: p.name, rate: p.rate, payment: pay, paid: n, left: months - n, crd: r2(crd), end: shiftMonth(p.start.slice(0, 7), months - 1),
      total: r2(p.total || pay * months), amount: p.amount };
  });
  if (!st.length) return null;
  const sum = (k) => r2(st.reduce((x, p) => x + p[k], 0));
  const amount = sum("amount"), crd = sum("crd"), payment = sum("payment");
  const paidMoney = st.reduce((x, p) => x + p.payment * p.paid, 0);
  return { payment, paid: Math.max(...st.map((p) => p.paid)), left: Math.max(...st.map((p) => p.left)), crd, end: st.map((p) => p.end).sort().pop(),
    repaid: r2(amount - crd), pct: amount ? (amount - crd) / amount : 0, interestTotal: r2(sum("total") - amount), interestPaid: r2(Math.max(0, paidMoney - (amount - crd))), parts: st };
}

export function loanStatus(loan, today = todayStr()) {
  if (loan && loan.parts && loan.parts.length) return partsStatus(loan.parts, today);
  const { amount, rate, months, start } = loan;
  if (!amount || !months || !start) return null;
  const i = (Number(rate) || 0) / 100 / 12;
  const pay = i ? (amount * i) / (1 - Math.pow(1 + i, -months)) : amount / months;
  const n = Math.max(0, Math.min(months, (+today.slice(0, 4) - +start.slice(0, 4)) * 12 + (+today.slice(5, 7) - +start.slice(5, 7)) + (+today.slice(8, 10) >= +start.slice(8, 10) ? 1 : 0)));
  const crd = i ? amount * Math.pow(1 + i, n) - pay * ((Math.pow(1 + i, n) - 1) / i) : amount - pay * n;
  const crdC = r2(Math.max(0, crd));
  return { payment: r2(pay), paid: n, left: months - n, crd: crdC, end: shiftMonth(start.slice(0, 7), months - 1),
    repaid: r2(amount - crdC), pct: amount ? (amount - crdC) / amount : 0, interestTotal: r2(pay * months - amount), interestPaid: r2(Math.max(0, pay * n - (amount - crdC))) };
}

export { longDate };

// ================================================================ statistiques
/** Périodes de paie terminées (les n dernières), avec leurs totaux. */
export function pastPeriods(state, n = 6, today = todayStr()) {
  const ps = months(state, today).filter((p) => p.end < today);
  return ps.slice(-n).map((p) => ({ ...p, t: totals(state, p) }));
}

/** Abonnements en cours (repérés dans les relevés) : total par mois et par an. */
export function subsSummary(state, today = todayStr()) {
  const list = recurring(state, today).filter((f) => !f.pos && ["abonnements", "sport"].includes(f.c) && f.rhythm === "chaque mois").sort((a, b) => b.perMonth - a.perMonth);
  const perMonth = r2(list.reduce((s, f) => s + f.perMonth, 0));
  return { list, perMonth, perYear: r2(perMonth * 12) };
}

export function trends(state, today = todayStr(), nMonths = 6) {
  const past = pastPeriods(state, nMonths, today);
  const cur = currentMonth(state, today);
  const curT = cur ? totals(state, cur) : null;
  const n = past.length || 1;
  const avgOut = r2(past.reduce((s, p) => s + p.t.out, 0) / n);
  const avgInc = r2(past.reduce((s, p) => s + p.t.inc, 0) / n);
  const avgSav = r2(past.reduce((s, p) => s + p.t.sav, 0) / n);
  // moyenne par catégorie
  const catAvg = {};
  for (const p of past) for (const [c, v] of Object.entries(p.t.byCat)) catAvg[c] = (catAvg[c] || 0) + v / n;
  const cats = Object.entries(catAvg).map(([c, avg]) => ({ c, avg: r2(avg), cur: r2((curT && curT.byCat[c]) || 0) }))
    .filter((x) => x.avg >= 5).sort((a, b) => b.avg - a.avg);
  // revenus : salaire / aides / autres
  const incBy = { revenus: 0, aides: 0, autre: 0 };
  for (const p of past) for (const t of periodOps(state, p)) if (isIncome(state, t)) incBy[t.c in incBy ? t.c : "autre"] += t.a / n;
  // commerçants (6 derniers mois)
  const from = past.length ? past[0].start : addDays(today, -180);
  const ids = personalIds(state);
  const spend = state.tx.filter((t) => ids.has(t.acc) && t.d >= from && t.a < 0 && !["interne", "change", "dd", ...SAVE_REAL, ...EXCEPTIONAL].includes(t.c));
  // mis à part (notaire, travaux…) et grosses dépenses qu'on pourrait mettre à part
  const allOut = state.tx.filter((t) => ids.has(t.acc) && t.d >= from && t.a < 0);
  const excTx = allOut.filter((t) => EXCEPTIONAL.includes(t.c)).sort((a, b) => a.a - b.a);
  const bigTx = spend.filter((t) => t.a <= -1000 && !["credit", "versjoint", "logement"].includes(t.c)).sort((a, b) => a.a - b.a).slice(0, 5);
  const mer = {};
  for (const t of spend) { const k = merchantKey(t.l); const m = (mer[k] = mer[k] || { k, n: 0, total: 0, c: t.c, l: t.l }); m.n++; m.total -= t.a; }
  const merchants = Object.values(mer).sort((a, b) => b.total - a.total).slice(0, 5).map((m) => ({ ...m, total: r2(m.total) }));
  // jours de la semaine
  const wd = [0, 0, 0, 0, 0, 0, 0];
  for (const t of spend) wd[(new Date(t.d + "T12:00").getDay() + 6) % 7] -= t.a;
  // jour par jour (période en cours)
  const days = {};
  if (cur) for (const t of periodOps(state, cur)) if (t.a < 0 && !SAVE_REAL.includes(t.c) && !EXCEPTIONAL.includes(t.c)) days[t.d] = (days[t.d] || 0) - t.a;
  // année en cours vs précédente, à la même date
  const y = +today.slice(0, 4), md = today.slice(4);
  const yearSum = (yy) => -state.tx.filter((t) => ids.has(t.acc) && t.a < 0 && !["interne", "change", "dd", ...SAVE_REAL, ...EXCEPTIONAL].includes(t.c) && t.d >= yy + "-01-01" && t.d <= yy + md).reduce((s, t) => s + t.a, 0);
  const year = { cur: r2(yearSum(y)), prev: r2(yearSum(y - 1)) };
  // épargne de l'année
  const yearSaved = r2(months(state, today).filter((p) => p.start.slice(0, 4) === String(y) && p.end < today).reduce((s, p) => { const t = totals(state, p); return s + t.inc - t.out; }, 0));
  return { past, cur, curT, avgOut, avgInc, avgSav, cats, incBy, merchants, wd, days, year, yearSaved, excTx, bigTx, from,
    rate: avgInc ? Math.round(((avgInc - avgOut) / avgInc) * 100) : 0 };
}

// ================================================================ abonnements
export function subscriptions(state, today = todayStr()) {
  return recurring(state, today).filter((r) => !r.pos && r.rhythm === "chaque mois" && !["logement", "credit", "impots", "versjoint"].includes(r.c));
}
/** Alertes : prix qui change, nouvel abonnement. */
export function subAlerts(state, today = todayStr()) {
  const out = [];
  const ids = personalIds(state);
  for (const s of subscriptions(state, today)) {
    const tx = state.tx.filter((t) => ids.has(t.acc) && t.a < 0 && merchantKey(t.l) === merchantKey(s.label)).sort((a, b) => (a.d < b.d ? -1 : 1));
    if (tx.length >= 2) {
      const last = -tx[tx.length - 1].a, prev = -tx[tx.length - 2].a;
      if (Math.abs(last - prev) > Math.max(0.5, prev * 0.03)) out.push({ key: s.key + "|" + last.toFixed(2), kind: "prix", name: s.name, c: s.c, from: prev, to: last });
    }
    if (tx.length && daysBetween(tx[0].d, today) <= 70) out.push({ key: s.key + "|new", kind: "nouveau", name: s.name, c: s.c, to: s.amount });
  }
  return out.filter((a) => !state.subsAck[a.key]);
}

// ================================================================ primes
export function primeNet(state, brut) {
  const r = state.primeRates || { cotis: 22, pas: 0 };
  return r2(brut * (1 - (Number(r.cotis) || 0) / 100) * (1 - (Number(r.pas) || 0) / 100));
}
export function primeStats(state, today = todayStr()) {
  const list = [...state.primes].sort((a, b) => (a.month < b.month ? 1 : -1));
  const lastN = (n) => list.slice(0, n);
  const avg = (arr, k) => (arr.length ? r2(arr.reduce((s, p) => s + p[k], 0) / arr.length) : 0);
  const y = today.slice(0, 4);
  const year = list.filter((p) => p.month.startsWith(y));
  return { list, avg6: avg(lastN(6), "net"), avg12: avg(lastN(12), "net"), avgBrut6: avg(lastN(6), "brut"),
    yearNet: r2(year.reduce((s, p) => s + p.net, 0)), yearBrut: r2(year.reduce((s, p) => s + p.brut, 0)) };
}

// ================================================================ remboursements attendus
export function checkReimb(state, fresh) {
  let n = 0;
  for (const r of state.reimb || []) {
    if (r.done) continue;
    const t = fresh.find((x) => x.a > 0 && Math.abs(x.a - r.a) <= Math.max(1, r.a * 0.02) && x.d >= addDays(r.d, -3));
    if (t) { r.done = true; r.doneTx = t.id; r.doneDate = t.d; n++; if (r.c && t.c !== r.c && !t.m) t.c = r.c; }
  }
  return n;
}

// ================================================================ objectifs
export function goalStatus(g, today = todayStr()) {
  const left = Math.max(0, (Number(g.target) || 0) - (Number(g.saved) || 0));
  const months = g.date ? Math.max(1, (+g.date.slice(0, 4) - +today.slice(0, 4)) * 12 + (+g.date.slice(5, 7) - +today.slice(5, 7))) : null;
  return { left: r2(left), pct: g.target ? Math.min(1, (g.saved || 0) / g.target) : 0, months, perMonth: months ? r2(left / months) : null, done: left <= 0 };
}

// ================================================================ simulateur
/** Combien de mois pour atteindre un montant en épargnant chaque mois (intérêts mensuels). */
export function monthsToReach(start, monthly, target, ratePct = 0) {
  const i = (Number(ratePct) || 0) / 100 / 12;
  let b = Number(start) || 0, m = 0;
  if (b >= target) return 0;
  if (monthly <= 0 && i <= 0) return null;
  while (b < target && m < 1200) { b = b * (1 + i) + monthly; m++; }
  return m >= 1200 ? null : m;
}
export function valueAfter(start, monthly, months, ratePct = 0) {
  const i = (Number(ratePct) || 0) / 100 / 12;
  let b = Number(start) || 0;
  for (let k = 0; k < months; k++) b = b * (1 + i) + monthly;
  return r2(b);
}

// ================================================================ bilan
/** Bilan d'une période terminée : à montrer dès que la paie suivante arrive. */
export function bilan(state, p, today = todayStr()) {
  const t = totals(state, p);
  const tr = trends(state, today);
  const top = Object.entries(t.byCat).sort((a, b) => b[1] - a[1])[0] || null;
  // plus grosse dépense « de vie » : pas le prêt, le loyer, le compte joint… ni la catégorie déjà affichée au-dessus
  const ops = periodOps(state, p).filter((x) => x.a < 0 && !SAVE_REAL.includes(x.c)
    && !["interne", "change", "dd", "credit", "logement", "versjoint", ...EXCEPTIONAL].includes(x.c) && (!top || x.c !== top[0]));
  const biggest = ops.sort((a, b) => a.a - b.a)[0] || null;
  const others = tr.past.filter((x) => x.id !== p.id);
  const avg = others.length ? others.reduce((s, x) => s + x.t.out, 0) / others.length : 0;
  return { p, t, saved: r2(t.inc - t.out), biggest, top: top ? { c: top[0], v: r2(top[1]) } : null,
    vsAvg: avg ? Math.round(((t.out - avg) / avg) * 100) : null };
}
/** Période dont le bilan n'a pas encore été vu (la dernière terminée, si la nouvelle paie est arrivée). */
export function pendingBilan(state, today = todayStr()) {
  const ps = months(state, today).filter((p) => p.end < today);
  const last = ps[ps.length - 1];
  if (!last || state.bilanSeen === last.id) return null;
  const cur = currentMonth(state, today);
  if (cur && !cur.realStart) return null;            // la paie n'est pas encore arrivée
  if (!state.tx.some((t) => t.d >= last.start && t.d <= last.end)) return null;
  return last;
}

/** Rappel d'import : le jour choisi est passé et aucun relevé n'a été importé depuis. */
export function importDue(state, today = todayStr()) {
  const day = Math.min(28, Math.max(1, +state.reminderDay || 5));
  const m = today.slice(0, 7), due = m + "-" + String(day).padStart(2, "0");
  if (today < due) return false;
  const last = state.accounts.map((a) => a.importedAt || "").sort().pop() || "";
  return last < due;
}

/** Étiquettes (#vacances…) : total par étiquette. */
export function tagTotals(state) {
  const out = {};
  for (const t of state.tx) for (const g of t.tags || []) { const x = (out[g] = out[g] || { tag: g, n: 0, total: 0 }); x.n++; x.total -= t.a; }
  return Object.values(out).map((x) => ({ ...x, total: r2(x.total) })).sort((a, b) => b.total - a.total);
}

// ================================================================ à classer
/** Dépenses que l'app n'a pas su classer, regroupées par commerçant (une seule question par commerçant). */
export function toClassify(state) {
  const skip = state.classifySkip || {};
  const groups = {};
  for (const t of state.tx) {
    if (t.c !== "autre" || t.m) continue;
    const k = merchantKey(t.l);
    if (skip[k]) continue;
    const g = (groups[k] = groups[k] || { key: k, l: t.l, n: 0, total: 0, ids: [], last: "" });
    g.n++; g.total = r2(g.total + t.a); g.ids.push(t.id);
    if (t.d > g.last) { g.last = t.d; g.l = t.l; }
  }
  // avec des années d'historique, on ne demande que ce qui compte : récent, fréquent ou gros montant
  const recent = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  return Object.values(groups).filter((g) => g.last >= recent || g.n >= 3 || Math.abs(g.total) >= 100)
    .sort((a, b) => b.n - a.n || Math.abs(b.total) - Math.abs(a.total));
}
/** Range toutes les opérations de ce commerçant et retient le choix pour les prochaines fois. */
export function classifyGroup(state, g, c) {
  addRule(state, suggestKeyword(g.l), c);
  for (const t of state.tx) if (g.ids.includes(t.id)) t.c = c;
}

// ================================================================ mode simple
// Salaire fixe + charges fixes (données une fois) ; primes, CAF et extras saisis chaque mois.
export function simpleState(state) {
  state.simple = state.simple || { setup: false, salary: 0, save: 0, charges: [], months: {} };
  state.simple.months = state.simple.months || {};
  state.simple.charges = state.simple.charges || [];
  state.simple.incomes = state.simple.incomes || []; // rentrées de chaque mois (pension, loyer perçu…)
  return state.simple;
}
/** Une charge « par an » compte pour 1/12 chaque mois. */
export const chargeMonthly = (c) => r2(c.per === "an" ? (Number(c.amount) || 0) / 12 : Number(c.amount) || 0);
export function chargesTotal(state) {
  return r2(simpleState(state).charges.reduce((s, c) => s + chargeMonthly(c), 0));
}
export function simpleMonth(state, m) {
  const sp = simpleState(state), d = sp.months[m] || {};
  const salary = d.salary != null ? Number(d.salary) : Number(sp.salary) || 0;
  const prime = Number(d.prime) || 0;
  // CAF (prime d'activité) : déclarée tous les 3 mois, le même montant revient 3 mois de suite
  let caf = 0, cafSet = d.caf != null, cafFrom = d.caf != null ? m : null;
  if (cafSet) caf = Number(d.caf) || 0;
  else {
    // versée par trimestre : on reprend le montant tant qu'on est dans le même trimestre (à partir de cafStart, ex. nov. → févr. → mai…)
    const back = sp.cafStart ? ((((+m.slice(0, 4) - +sp.cafStart.slice(0, 4)) * 12 + (+m.slice(5, 7) - +sp.cafStart.slice(5, 7))) % 3) + 3) % 3 : 2;
    for (let i = 1; i <= back; i++) { const pm = shiftMonth(m, -i), x = sp.months[pm]; if (x && x.caf != null) { caf = Number(x.caf) || 0; cafSet = true; cafFrom = pm; break; } }
  }
  const inc = d.inc || [], exp = d.exp || [];
  const off = d.incOff || [];
  const incMonthly = sp.incomes.filter((x) => !off.includes(x.id) && (!x.from || x.from <= m));
  const incOther = r2(inc.reduce((s, x) => s + (Number(x.a) || 0), 0) + incMonthly.reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const expOther = r2(exp.reduce((s, x) => s + (Number(x.a) || 0), 0));
  const save = d.save != null ? Number(d.save) : Number(sp.save) || 0;
  const charges = d.charges != null ? Number(d.charges) : chargesTotal(state);
  const income = r2(salary + prime + caf + incOther);
  const left = r2(income - charges - save - expOther);
  return { m, salary, prime, caf, inc, exp, incMonthly, incOther, expOther, save, charges, income, left,
    primeSet: d.prime != null, cafSet, cafFrom, salaryOverride: d.salary != null };
}
