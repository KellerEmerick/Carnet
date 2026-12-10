// Interface : écrans, feuilles modales, actions.
import {
  esc, eur, eur0, signedEur, todayStr, addDays, relDay, longDate, monthLabel, shiftMonth, plural, norm, uid,
  suggestKeyword, prettyLabel, fmtDate, daysBetween,
} from "./util.js";
import { PROFILES, ACCOUNT_TYPES } from "./defaults.js";
import { readBankFile, parseAmount } from "./parse.js";
import { analyse } from "./importer.js";
import * as M from "./model.js";
import * as Store from "./store.js";
import { parseApplePay, searchSymbol, fetchPrice } from "./extras.js";

const APP_NAME = "Comptes";
let S = null;
const ui = { tab: "home", q: "", acc: "all", pIdx: null, jMonth: null, showAllUpcoming: false, opsLimit: 150 };
const app = document.getElementById("app");

// ------------------------------------------------------------------ icônes (dessinées pour l'app)
const svg = (p, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const I = {
  home: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>', 1.8),
  list: svg('<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>', 1.8),
  pie: svg('<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>', 1.8),
  bank: svg('<path d="M3 9.5 12 4l9 5.5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20.5h18"/>', 1.8),
  cart: svg('<path d="M3 4h2l2.2 11h11l2-8H6.3"/><circle cx="9" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>', 1.8),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>', 1.6),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 2.2),
  cal: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>', 1.8),
  down: svg('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 19.5h16"/>', 1.9),
  chev: '<svg class="chev" viewBox="0 0 8 13" aria-hidden="true"><path d="M1.5 1.5 6.5 6.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  left: svg('<path d="M15 5l-7 7 7 7"/>', 2.4),
  right: svg('<path d="M9 5l7 7-7 7"/>', 2.4),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', 2),
  card: svg('<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3"/>', 1.8),
  doc: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>', 1.6),
  chart: svg('<path d="M4 19h16"/><path d="M6 15l4-4 3 3 5-6"/>', 1.9),
};
const TAB_DEFS = {
  home: ["Accueil", I.home], ops: ["Opérations", I.list], budget: ["Budget", I.pie],
  patrimoine: ["Patrimoine", I.bank], joint: ["Joint", I.cart], settings: ["Réglages", I.gear],
};
const tabs = () => S.features.patrimoine ? ["home", "ops", "budget", "patrimoine", "settings"] : ["home", "ops", "budget", "joint", "settings"];

// ------------------------------------------------------------------ petits morceaux d'interface
const catIc = (c, letter) => `<span class="ic" style="--c:${c.color}">${esc((letter || c.name)[0].toUpperCase())}</span>`;
const amountCls = (a) => (a > 0 ? "pos" : "neg");
const accName = (id) => (S.accounts.find((a) => a.id === id) || {}).name || "—";

function header(title, { left = "", right = "", sub = "" } = {}) {
  return `<div class="nav"><div class="left">${left}</div><div class="small-title">${esc(title)}</div><div class="right">${right}</div></div>
  <h1 class="large">${esc(title)}</h1>${sub ? `<p class="sub-title">${sub}</p>` : ""}`;
}
function section(title, body, { action = "", foot = "", cap = false } = {}) {
  return `<div class="section">${title ? `<div class="section-h">${cap ? `<span class="cap">${esc(title)}</span>` : `<h2>${esc(title)}</h2>`}${action}</div>` : ""}
  <div class="group">${body}</div>${foot ? `<p class="foot">${foot}</p>` : ""}</div>`;
}
function txRow(t) {
  const c = M.cat(S, t.c);
  const tag = t.src === "applepay" ? " · Apple Pay" : t.src === "main" ? " · saisie" : "";
  return `<button class="row ind" data-a="tx" data-id="${t.id}">${catIc(c, prettyLabel(t.l))}
    <div class="main"><div class="t">${esc(prettyLabel(t.l))}</div><div class="s">${esc(c.name)}${tag}</div></div>
    <div class="v ${amountCls(t.a)}">${signedEur(t.a)}</div></button>`;
}
function bar(pct, color = "var(--green)", mark = null) {
  return `<div class="bar"><i style="width:${Math.max(0, Math.min(100, pct * 100))}%;background:${color}"></i>${mark != null ? `<b style="left:${Math.min(100, mark * 100)}%"></b>` : ""}</div>`;
}
const budgetColor = (r, progress) => (r > 1 ? "var(--red)" : r > progress + 0.1 ? "var(--orange)" : "var(--green)");

// ------------------------------------------------------------------ écrans
function screenWelcome(step = 1, chosen = null) {
  if (step === 1) {
    return `<div class="welcome"><img class="logo" src="icons/icon-192.png" alt="">
      <h1>Bienvenue</h1><p>Tes comptes, ton budget et ton prévisionnel. Tout reste dans ce téléphone.</p>
      <div class="section"><div class="group">
        ${Object.entries(PROFILES).map(([k, p]) => `<button class="row" data-a="pickProfile" data-k="${k}"><div class="main"><div class="t">Je suis ${esc(p.name)}</div></div>${I.chev}</button>`).join("")}
      </div></div></div>`;
  }
  return `<div class="welcome"><h1>Ta paie</h1><p>Le budget se calcule d’une paie à la suivante.</p>
    <div class="seg" id="payseg">${[["fixe", "Date fixe"], ["auto", "Elle varie"], ["mois", "Du 1er au 31"]].map(([k, l]) =>
      `<button data-a="payMode" data-k="${k}" class="${S.pay.mode === k ? "on" : ""}">${l}</button>`).join("")}</div>
    <div class="section ${S.pay.mode === "fixe" ? "" : "hidden"}" id="payday"><div class="group"><div class="field"><label>Jour de paie</label>
      <input type="number" inputmode="numeric" min="1" max="31" value="${S.pay.day}" data-in="payDay"></div></div>
      <p class="foot">Si la paie arrive un peu avant (week-end), l’app prend la vraie date.</p></div>
    <p class="foot ${S.pay.mode === "auto" ? "" : "hidden"}" id="payauto" style="margin:0 32px 24px;text-align:center">L’app repère ta paie dans tes relevés et devine la date de la suivante.</p>
    <div class="section"><button class="btn" data-a="finishWelcome">Commencer</button></div></div>`;
}

function screenHome() {
  const name = PROFILES[S.profile].name;
  if (!S.accounts.length) {
    return header("Bonjour " + name) + `<div class="empty"><span class="ic" style="--c:var(--accent)">${I.doc}</span><h3>Commence par tes relevés</h3>
      <p>Télécharge le relevé de chaque compte sur l’app ou le site de ta banque (CSV ou Excel), puis importe-les ici, tous d’un coup.</p></div>
      <div class="section"><button class="btn" data-a="import">${I.down} Importer mes relevés</button></div>
      <div class="section"><button class="btn tinted" data-a="addAccount">Ajouter un compte à la main</button></div>`;
  }
  const f = M.forecast(S);
  const p = f.period;
  const nextTxt = f.nextPay ? "le " + longDate(f.nextPay) : "fin de mois";
  const color = f.left < 0 ? "bad" : f.perDay < 10 ? "warn" : "";
  let h = header("Bonjour " + name);
  h += `<div class="hero"><div class="lbl">Il te restera à la paie (${esc(nextTxt)})</div>
    <div class="big ${color}">${eur0(f.left)}</div>
    <div class="per">soit <b>${eur0(Math.max(0, f.perDay))} par jour</b> pendant ${plural(f.daysLeft, "jour")}</div>
    <div class="lines">
      <div class="line"><span>Solde aujourd’hui</span><span>${eur(f.balance)}</span></div>
      <div class="line"><span>Charges fixes à venir</span><span>${signedEur(f.fixedSum)}</span></div>
      <div class="line"><span>Dépenses prévues</span><span>${signedEur(-f.plannedSum)}</span></div>
    </div></div>`;
  if (f.missing.length) {
    h += section("", `<button class="row" data-a="setBalance" data-id="${S.accounts.find((a) => a.name === f.missing[0]).id}"><div class="main"><div class="t warn">Solde de « ${esc(f.missing[0])} » inconnu</div>
      <div class="s">Indique-le pour un prévisionnel juste</div></div>${I.chev}</button>`);
  }
  h += `<div class="btns"><button class="btn tinted" data-a="addPlanned">${I.cal} Prévoir une dépense</button></div>`;
  const up = [...f.fixed.map((x) => ({ d: x.d, l: x.name, a: x.a, c: x.c, kind: "fixe" })), ...f.planned.map((x) => ({ d: x.d, l: x.l, a: -Math.abs(x.a), c: x.c, kind: "prévue", id: x.id }))]
    .sort((a, b) => (a.d < b.d ? -1 : 1));
  if (up.length) {
    const shown = ui.showAllUpcoming ? up : up.slice(0, 5);
    h += section("D’ici la paie", shown.map((x) => {
      const c = M.cat(S, x.c || "autre");
      const late = x.d < todayStr();
      return `<${x.id ? `button data-a="planned" data-id="${x.id}"` : "div"} class="row ind">${catIc(c, x.l)}<div class="main"><div class="t">${esc(x.l)}</div>
        <div class="s ${late ? "warn" : ""}">${late ? "Prévue le " + longDate(x.d) + " · pas encore vue" : relDay(x.d)} · ${x.kind}</div></div>
        <div class="v ${amountCls(x.a)}">${signedEur(x.a)}</div></${x.id ? "button" : "div"}>`;
    }).join(""), { action: up.length > 5 ? `<button class="link" data-a="toggleUpcoming">${ui.showAllUpcoming ? "Moins" : "Tout voir (" + up.length + ")"}</button>` : "" });
  }
  if (S.features.joint && S.features.patrimoine) h += jointCard();
  if (p) {
    const b = M.budget(S, p);
    const over = b.rows.filter((r) => r.budget && r.spent > r.budget);
    h += section("Depuis la paie", `<div class="row"><div class="main"><div class="t">Dépensé</div><div class="s">depuis le ${longDate(p.start)}</div></div><div class="v">${eur(b.totals.out)}</div></div>
      ${b.totals.inc ? `<div class="row"><div class="main"><div class="t">Rentrées</div></div><div class="v pos">${signedEur(b.totals.inc)}</div></div>` : ""}
      ${over.map((r) => `<button class="row" data-a="tab" data-k="budget"><div class="main"><div class="t bad">${esc(r.name)} : budget dépassé</div><div class="s">${eur0(r.spent)} sur ${eur0(r.budget)}</div></div>${I.chev}</button>`).join("")}`);
  }
  h += section("", `<button class="row ind" data-a="applePay"><span class="ic" style="--c:var(--accent)">${I.card}</span><div class="main"><div class="t">Récupérer mes paiements Apple Pay</div>
    <div class="s">Fichier noté par le raccourci</div></div>${I.chev}</button>`);
  const last = S.accounts.map((a) => a.lastImport).filter(Boolean).sort().pop();
  h += `<div class="section"><button class="btn" data-a="import">${I.down} Importer les relevés du mois</button>
    ${last ? `<p class="foot" style="text-align:center">Dernier relevé : opérations jusqu’au ${longDate(last, true)}</p>` : ""}</div>`;
  return h;
}

function jointCard() {
  const j = M.jointMonth(S);
  if (!j.accs.length) return "";
  const r = j.budget ? j.spent / j.budget : 0;
  return section("Courses (compte joint)", `<button class="row" data-a="${S.features.patrimoine ? "openJoint" : "tab"}" data-k="joint" style="display:block">
    <div style="display:flex;justify-content:space-between;margin-bottom:8px"><span>${eur0(j.spent)} dépensés</span><span class="muted num">reste ${eur0(j.left)}</span></div>
    ${bar(r, r > 1 ? "var(--red)" : r > 0.85 ? "var(--orange)" : "var(--green)")}</button>`);
}

function screenOps() {
  let h = header("Opérations");
  h += `<label class="search">${I.search}<input type="search" placeholder="Rechercher" value="${esc(ui.q)}" data-in="q" enterkeyhint="search"></label>`;
  const accs = S.accounts.filter((a) => a.type !== "invest" && a.type !== "credit");
  if (accs.length > 1) h += `<div class="seg">${[["all", "Tous"], ...accs.map((a) => [a.id, a.name])].map(([k, l]) =>
    `<button data-a="opsAcc" data-k="${k}" class="${ui.acc === k ? "on" : ""}">${esc(l)}</button>`).join("")}</div>`;
  const q = norm(ui.q);
  let list = S.tx.filter((t) => (ui.acc === "all" || t.acc === ui.acc) && (!q || norm(t.l + " " + M.cat(S, t.c).name + " " + t.a.toFixed(2).replace(".", ",")).includes(q)))
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  if (!list.length) return h + `<div class="empty"><span class="ic" style="--c:var(--accent)">${I.list}</span><h3>${q ? "Aucun résultat" : "Aucune opération"}</h3><p>${q ? "" : "Importe un relevé depuis l’accueil."}</p></div>`;
  const total = list.length;
  list = list.slice(0, ui.opsLimit);
  const byDay = {};
  for (const t of list) (byDay[t.d] = byDay[t.d] || []).push(t);
  for (const [d, ts] of Object.entries(byDay)) h += section(relDay(d), ts.map(txRow).join(""), { cap: true });
  if (total > list.length) h += `<div class="section"><button class="btn tinted" data-a="moreOps">Voir plus (${total - list.length})</button></div>`;
  return h;
}

function screenBudget() {
  const ps = M.periods(S);
  if (!ps.length || !S.tx.length) return header("Budget") + `<div class="empty"><span class="ic" style="--c:var(--accent)">${I.pie}</span><h3>Pas encore de budget</h3><p>Importe tes relevés : l’app repère ta paie et tes charges fixes.</p></div>`;
  if (ui.pIdx == null || ui.pIdx >= ps.length) { const cur = M.currentPeriod(S); ui.pIdx = Math.max(0, ps.findIndex((p) => p.id === cur.id)); }
  const p = ps[ui.pIdx];
  const b = M.budget(S, p);
  let h = header("Budget");
  h += `<div class="stepper"><button class="iconbtn" data-a="period" data-k="-1" ${ui.pIdx ? "" : "disabled style='opacity:.3'"} aria-label="Période précédente">${I.left}</button>
    <div class="ttl">${esc(p.title)}<div class="s">du ${longDate(p.start)} au ${longDate(p.end)}</div></div>
    <button class="iconbtn" data-a="period" data-k="1" ${ui.pIdx < ps.length - 1 ? "" : "disabled style='opacity:.3'"} aria-label="Période suivante">${I.right}</button></div>`;
  const t = b.totals;
  h += section("", `<div class="row"><div class="main">Rentrées</div><div class="v pos">${signedEur(t.inc)}</div></div>
    <div class="row"><div class="main">Dépenses</div><div class="v">${signedEur(-t.out)}</div></div>
    ${t.sav ? `<div class="row"><div class="main">Mis de côté</div><div class="v">${signedEur(-t.sav)}</div></div>` : ""}
    <div class="row"><div class="main"><b>Solde de la période</b></div><div class="v"><b>${signedEur(t.inc - t.out - t.sav)}</b></div></div>`);
  const prog = p.start <= todayStr() && p.end >= todayStr() ? b.progress : 1;
  h += section("Par catégorie", b.rows.length ? b.rows.map((r) => {
    const ratio = r.budget ? r.spent / r.budget : 0;
    return `<button class="row ind" data-a="catBudget" data-id="${r.id}" style="flex-wrap:wrap">${catIc(r)}
      <div class="main"><div style="display:flex;justify-content:space-between;gap:8px"><span class="t">${esc(r.name)}</span>
      <span class="num">${eur0(r.spent)}${r.budget ? `<span class="muted"> / ${eur0(r.budget)}</span>` : ""}</span></div>
      ${r.budget ? `<div style="margin-top:7px">${bar(ratio, budgetColor(ratio, prog), prog)}</div>` : `<div class="s">Pas de budget · toucher pour en fixer un</div>`}</div></button>`;
  }).join("") : `<div class="row muted">Aucune dépense sur cette période.</div>`, { foot: "Le trait sur les barres montre où tu en es dans la période." });
  const sal = M.salaryInfo(S);
  const rec = M.recurring(S).filter((r) => !(r.pos && sal.kw && norm(r.label).includes(norm(sal.kw))));
  if (rec.length) {
    const sumOut = rec.filter((r) => !r.pos).reduce((s, r) => s + r.perMonth, 0);
    h += section("Charges fixes", rec.map((r) => `<button class="row ind" data-a="fixed" data-k="${esc(r.key)}">${catIc(M.cat(S, r.c), r.name)}
      <div class="main"><div class="t">${esc(r.name)}</div><div class="s">${r.rhythm} · prochain ${relDay(r.next).toLowerCase()}</div></div>
      <div class="v ${r.pos ? "pos" : ""}">${r.pos ? "+" : "−"}${eur(r.amount)}</div></button>`).join(""),
    { foot: `Environ ${eur0(sumOut)} de charges fixes par mois, repérées dans tes relevés.` });
  }
  return h;
}

function screenPatrimoine() {
  const nw = M.netWorth(S);
  let h = header("Patrimoine", { right: `<button class="iconbtn" data-a="addAccount" aria-label="Ajouter un compte">${I.plus}</button>` });
  const hist = Object.entries(S.history || {}).sort();
  const prev = hist.length > 1 ? hist[hist.length - 2][1].net : null;
  h += `<div class="hero"><div class="lbl">Patrimoine net</div><div class="big">${eur0(nw.net)}</div>
    ${prev != null ? `<div class="per">${signedEur(nw.net - prev, 0)} depuis ${monthLabel(hist[hist.length - 2][0]).toLowerCase()}</div>` : `<div class="per">La courbe se construit mois après mois.</div>`}
    ${hist.length > 1 ? sparkline(hist.map(([, v]) => v.net)) : ""}</div>`;
  for (const [type, def] of Object.entries(ACCOUNT_TYPES)) {
    if (type === "credit" && !S.features.credit) continue;
    const rows = nw.rows.filter((r) => r.acc.type === type);
    if (!rows.length) continue;
    h += section(def.label === "Compte courant" ? "Comptes courants" : def.label === "Compte joint" ? "Compte joint" : def.label === "Livret / épargne" ? "Épargne" : def.label === "Crédit" ? "Crédit immo" : "Investissements",
      rows.map((r) => {
        const a = r.acc;
        let s = a.bank || ACCOUNT_TYPES[a.type].label;
        if (a.type === "invest") { const n = S.positions.filter((p) => p.acc === a.id).length; s = plural(n, "ligne"); }
        if (a.type === "credit" && a.loan) { const ls = M.loanStatus(a.loan); if (ls) s = `${eur0(ls.payment)}/mois · fin ${monthLabel(ls.end).toLowerCase()}`; }
        if (a.anchor && a.type !== "invest" && a.type !== "credit") s += " · solde du " + fmtDate(a.anchor.date);
        return `<button class="row" data-a="account" data-id="${a.id}"><div class="main"><div class="t">${esc(a.name)}</div><div class="s">${esc(s)}</div></div>
          <div class="v ${r.value < 0 ? "" : ""}">${r.value == null ? `<span class="warn">à indiquer</span>` : eur0(r.value)}</div>${I.chev}</button>`;
      }).join(""), { action: `<span class="muted num" style="font-size:15px">${eur0(nw.by[type] || 0)}</span>` });
  }
  h += `<div class="section"><button class="btn tinted" data-a="addAccount">${I.plus} Ajouter un compte</button></div>`;
  if (S.positions.length) h += `<div class="section"><button class="btn tinted" data-a="refreshPrices">${I.chart} Mettre à jour les cours</button></div>`;
  return h;
}

function sparkline(vals) {
  const w = 300, hgt = 80, min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * w, hgt - 6 - ((v - min) / span) * (hgt - 12)]);
  const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
  return `<svg class="chart" viewBox="0 0 ${w} ${hgt}" preserveAspectRatio="none" style="height:80px;margin-top:12px" role="img" aria-label="Évolution du patrimoine">
    <path d="${d} L${w} ${hgt} L0 ${hgt}Z" fill="var(--accent)" opacity=".12"/><path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

function screenJoint() {
  const month = ui.jMonth || todayStr().slice(0, 7);
  const j = M.jointMonth(S, month);
  let h = header("Compte joint");
  if (!j.accs.length) {
    return h + `<div class="empty"><span class="ic" style="--c:var(--green)">${I.cart}</span><h3>Pas encore de compte joint</h3><p>Importe le relevé du compte joint : à l’import, choisis le type « Compte joint ».</p></div>
      <div class="section"><button class="btn" data-a="import">${I.down} Importer un relevé</button></div>`;
  }
  h += `<div class="stepper"><button class="iconbtn" data-a="jMonth" data-k="-1" aria-label="Mois précédent">${I.left}</button><div class="ttl">${monthLabel(month)}</div>
    <button class="iconbtn" data-a="jMonth" data-k="1" aria-label="Mois suivant" ${month >= todayStr().slice(0, 7) ? "disabled style='opacity:.3'" : ""}>${I.right}</button></div>`;
  const r = j.budget ? j.spent / j.budget : 0;
  h += `<div class="hero"><div class="lbl">Reste pour les courses</div><div class="big ${j.left < 0 ? "bad" : ""}">${eur0(j.left)}</div>
    <div class="per">${eur0(j.spent)} dépensés sur ${eur0(j.budget)}</div><div style="margin-top:12px">${bar(r, r > 1 ? "var(--red)" : r > 0.85 ? "var(--orange)" : "var(--green)")}</div>
    <div class="lines"><div class="line"><span>Versements reçus</span><span>${signedEur(j.inn)}</span></div>
    ${j.hasAnchor ? `<div class="line"><span>Solde du compte</span><span>${eur(j.balance)}</span></div>` : ""}</div></div>`;
  h += j.tx.length ? section("Opérations", j.tx.map(txRow).join("")) : `<div class="empty"><p>Aucune opération ce mois-ci.</p></div>`;
  h += `<p class="foot" style="margin-bottom:24px">Bientôt : quand l’un de vous importe le relevé du joint, l’app de l’autre se mettra à jour toute seule.</p>`;
  return h;
}

function screenSettings() {
  const prof = PROFILES[S.profile];
  let h = header("Réglages");
  h += section("Profil", `<div class="row"><div class="main">Profil</div><div class="v muted">${esc(prof.name)}</div></div>`);
  h += section("Paie", `<div class="field"><label>Calcul</label><select data-in="payModeSel">
      ${[["fixe", "Date fixe"], ["auto", "Repérée dans le relevé"], ["mois", "Du 1er au 31"]].map(([k, l]) => `<option value="${k}" ${S.pay.mode === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
    ${S.pay.mode === "fixe" ? `<div class="field"><label>Jour de paie</label><input type="number" inputmode="numeric" min="1" max="31" value="${S.pay.day}" data-in="payDay"></div>` : ""}
    ${S.pay.mode === "auto" ? `<div class="field"><label>Mot-clé</label><input placeholder="${esc(M.salaryInfo(S).kw || "automatique")}" value="${esc(S.pay.kw || "")}" data-in="payKw"></div>` : ""}`,
  { foot: S.pay.mode === "auto" ? "Mot-clé : un mot du libellé de ta paie si l’app se trompe (sinon laisse vide)." : "" });
  h += section("Comptes", (S.accounts.length ? S.accounts.map((a) => `<button class="row" data-a="account" data-id="${a.id}"><div class="main"><div class="t">${esc(a.name)}</div>
    <div class="s">${esc(ACCOUNT_TYPES[a.type].label)}${a.bank ? " · " + esc(a.bank) : ""}</div></div>${I.chev}</button>`).join("") : "")
    + `<button class="row" data-a="addAccount"><div class="main" style="color:var(--accent)">Ajouter un compte</div></button>`);
  h += section("Classement", `<button class="row" data-a="cats"><div class="main">Catégories et budgets</div><div class="v muted">${S.categories.length}</div>${I.chev}</button>
    <button class="row" data-a="rules"><div class="main">Règles de classement</div><div class="v muted">${S.rules.length}</div>${I.chev}</button>`);
  h += section("Compte joint", `<div class="field"><label>Budget courses</label><input type="number" inputmode="decimal" value="${S.joint.budget}" data-in="jointBudget"><span class="muted">€/mois</span></div>`);
  h += section("Apple Pay", `<button class="row" data-a="applePayHelp"><div class="main">Installer le raccourci Apple Pay</div>${I.chev}</button>
    <button class="row" data-a="applePay"><div class="main">Récupérer mes paiements</div>${I.chev}</button>`);
  if (S.features.invest) h += section("Cours de bourse", `<div class="field"><label>Clé Twelve Data</label><input placeholder="à coller ici" value="${esc(S.priceApi.key)}" data-in="priceKey" autocomplete="off" autocapitalize="off"></div>`,
    { foot: "Gratuite sur twelvedata.com (« Get free API key »). Seul le symbole de l’action est envoyé pour connaître son cours." });
  h += section("Sauvegarde", `<button class="row" data-a="export"><div class="main">Exporter une sauvegarde</div>${I.chev}</button>
    <button class="row" data-a="restore"><div class="main">Restaurer une sauvegarde</div>${I.chev}</button>
    <button class="row" data-a="backups"><div class="main">Copies automatiques</div>${I.chev}</button>`,
  { foot: "Tout est enregistré dans ce téléphone. Exporte une sauvegarde dans Fichiers → iCloud Drive après chaque import du mois." });
  h += section("", `<button class="row" data-a="wipe"><div class="main bad">Tout effacer</div></button>`);
  h += `<p class="foot" style="text-align:center;margin-bottom:24px">${APP_NAME} · version 0.1</p>`;
  return h;
}

// ------------------------------------------------------------------ rendu
function render() {
  if (!S.profile || ui.welcome) {
    app.innerHTML = screenWelcome(ui.welcome || 1);
    document.querySelector(".tabbar")?.remove();
    return;
  }
  const fn = { home: screenHome, ops: screenOps, budget: screenBudget, patrimoine: screenPatrimoine, joint: screenJoint, settings: screenSettings }[ui.tab];
  const y = window.scrollY;
  app.innerHTML = fn();
  let tb = document.querySelector(".tabbar");
  if (!tb) { tb = document.createElement("nav"); tb.className = "tabbar"; tb.setAttribute("aria-label", "Onglets"); document.body.appendChild(tb); }
  tb.innerHTML = `<div class="tabs">${tabs().map((k) => `<button data-a="tab" data-k="${k}" class="${ui.tab === k ? "on" : ""}" aria-current="${ui.tab === k ? "page" : "false"}">${TAB_DEFS[k][1]}<span>${TAB_DEFS[k][0]}</span></button>`).join("")}</div>
    <button class="fab" data-a="addExpense" aria-label="Ajouter une dépense">${I.plus}</button>`;
  window.scrollTo(0, ui.keepScroll ? y : 0);
  ui.keepScroll = false;
  onScroll();
}
function rerender() { ui.keepScroll = true; render(); }
function onScroll() { document.querySelector(".nav")?.classList.toggle("scrolled", window.scrollY > 36); }
window.addEventListener("scroll", onScroll, { passive: true });

function commit(msg) { M.snapshot(S); Store.save(S); rerender(); if (msg) toast(msg); }

// ------------------------------------------------------------------ feuilles modales et toasts
let sheetDone = null;
function openSheet(title, body, { done = null, doneLabel = "OK", cancel = "Annuler" } = {}) {
  closeSheet(true);
  sheetDone = done;
  const scrim = document.createElement("div"); scrim.className = "scrim"; scrim.dataset.a = "closeSheet";
  const sh = document.createElement("div"); sh.className = "sheet"; sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", title);
  sh.innerHTML = `<div class="grab"></div><div class="sh"><button class="iconbtn" data-a="closeSheet">${cancel}</button><h3>${esc(title)}</h3>
    ${done ? `<button class="iconbtn done" data-a="sheetDone">${doneLabel}</button>` : `<span style="min-width:70px"></span>`}</div>${body}`;
  document.body.append(scrim, sh);
  document.body.style.overflow = "hidden";
  requestAnimationFrame(() => { scrim.classList.add("on"); sh.classList.add("on"); });
  return sh;
}
function closeSheet(instant = false) {
  const els = document.querySelectorAll(".sheet, .scrim");
  document.body.style.overflow = "";
  els.forEach((e) => { if (instant) e.remove(); else { e.classList.remove("on"); setTimeout(() => e.remove(), 320); } });
}
let toastT;
function toast(text) {
  let t = document.querySelector(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.textContent = text;
  requestAnimationFrame(() => t.classList.add("on"));
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2800);
}
const sheetVal = (name) => { const e = document.querySelector(`.sheet [name="${name}"]`); return e ? e.value.trim() : ""; };
const catGrid = (sel, only) => `<div class="cats">${S.categories.filter((c) => !only || only(c)).map((c) =>
  `<button data-a="pickCat" data-id="${c.id}" class="${c.id === sel ? "on" : ""}">${catIc(c)}<span>${esc(c.name)}</span></button>`).join("")}</div>`;
const spendCats = (c) => !["revenus", "interne", "dd"].includes(c.id);
function pickFile(accept, multiple = false) {
  return new Promise((res) => {
    const i = document.createElement("input");
    i.type = "file"; i.accept = accept; i.multiple = multiple;
    i.onchange = () => res([...i.files]);
    i.click();
  });
}

// ------------------------------------------------------------------ actions
const A = {
  tab: (d) => { closeSheet(true); ui.tab = d.k; if (d.k === "budget") ui.pIdx = null; render(); },
  closeSheet: () => closeSheet(),
  sheetDone: async () => { if (sheetDone && (await sheetDone()) !== false) closeSheet(); },
  toggleUpcoming: () => { ui.showAllUpcoming = !ui.showAllUpcoming; rerender(); },
  opsAcc: (d) => { ui.acc = d.k; ui.opsLimit = 150; rerender(); },
  moreOps: () => { ui.opsLimit += 300; rerender(); },
  period: (d) => { ui.pIdx += +d.k; rerender(); },
  jMonth: (d) => { ui.jMonth = shiftMonth(ui.jMonth || todayStr().slice(0, 7), +d.k); rerender(); },
  openJoint: () => { ui.tab = "joint"; render(); },

  pickProfile: (d) => { S.profile = d.k; S.features = { ...PROFILES[d.k].features }; S.pay.mode = d.k === "emerick" ? "fixe" : "auto"; ui.welcome = 2; render(); },
  payMode: (d) => { S.pay.mode = d.k; render(); },
  finishWelcome: () => { ui.welcome = null; Store.save(S); render(); },

  pickCat: (d, el) => { el.parentElement.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === el)); el.closest(".sheet").dataset.cat = d.id; },

  // ---- import des relevés
  import: async () => {
    const files = await pickFile(".csv,.xlsx,.xls,.txt,.html,.htm,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", true);
    if (!files.length) return;
    const found = [], errors = [];
    for (const f of files) {
      try {
        for (const r of analyse(await readBankFile(await f.arrayBuffer(), f.name), f.name)) found.push({ file: f.name, res: r });
      } catch (e) { errors.push(f.name + " : " + e.message); }
    }
    if (!found.length) { openSheet("Import impossible", `<div class="section"><div class="group">${errors.map((e) => `<div class="row">${esc(e)}</div>`).join("")}</div></div>`); return; }
    importSheet(found, errors);
  },

  // ---- opérations
  tx: (d) => txSheet(S.tx.find((t) => t.id === d.id)),
  addExpense: () => expenseSheet(),
  addPlanned: () => plannedSheet(),
  planned: (d) => plannedSheet(S.planned.find((p) => p.id === d.id)),
  catBudget: (d) => catBudgetSheet(d.id),
  fixed: (d) => fixedSheet(d.k),

  // ---- comptes
  addAccount: () => accountSheet(),
  account: (d) => accountSheet(S.accounts.find((a) => a.id === d.id)),
  setBalance: (d) => balanceSheet(S.accounts.find((a) => a.id === d.id)),
  refreshPrices: async () => {
    let ok = 0, err = "";
    for (const p of S.positions.filter((p) => p.symbol)) {
      try { p.price = await fetchPrice(p, S.priceApi.key); p.priceDate = todayStr(); ok++; } catch (e) { err = e.message; }
    }
    commit(ok ? `${plural(ok, "cours mis", "cours mis")} à jour` : err || "Aucun cours à mettre à jour");
  },

  // ---- Apple Pay
  applePay: async () => {
    const [f] = await pickFile(".txt,.csv,text/plain");
    if (!f) return;
    const items = parseApplePay(await f.text(), S.categories);
    const seen = new Set(S.applePaySeen);
    let n = 0;
    for (const it of items) {
      if (seen.has(it.key)) continue;
      M.addManual(S, { d: it.d, l: it.l, a: it.a, c: it.c, src: "applepay" });
      S.applePaySeen.push(it.key); n++;
    }
    S.applePaySeen = S.applePaySeen.slice(-2000);
    commit(n ? plural(n, "paiement ajouté", "paiements ajoutés") : "Aucun nouveau paiement");
  },
  applePayHelp: () => applePayHelpSheet(),

  // ---- réglages
  cats: () => catsSheet(),
  rules: () => rulesSheet(),
  export: async () => {
    const f = Store.exportFile(S);
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: f.name }); return; } catch (e) { if (e.name === "AbortError") return; } }
    const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click();
  },
  restore: async () => {
    const [f] = await pickFile(".json,application/json");
    if (!f) return;
    try {
      const s = Store.parseBackup(await f.text());
      if (!confirm("Remplacer toutes les données de ce téléphone par cette sauvegarde ?")) return;
      S = s; await Store.save(S, true); render(); toast("Sauvegarde restaurée");
    } catch (e) { alert(e.message); }
  },
  backups: async () => {
    const ks = await Store.backups();
    openSheet("Copies automatiques", section("", ks.length ? ks.map((k) => `<button class="row" data-a="useBackup" data-k="${k}"><div class="main">${longDate(k.slice(7), true)}</div>${I.chev}</button>`).join("") : `<div class="row muted">Aucune copie pour l’instant.</div>`,
      { foot: "Une copie par jour d’utilisation, les 14 dernières sont gardées." }));
  },
  useBackup: async (d) => {
    if (!confirm("Revenir à la copie du " + longDate(d.k.slice(7), true) + " ?")) return;
    S = Store.upgrade(await Store.readBackup(d.k)); await Store.save(S, true); closeSheet(); render(); toast("Copie restaurée");
  },
  wipe: async () => {
    if (!confirm("Effacer toutes les données de l’app sur ce téléphone ? Pense à exporter une sauvegarde avant.")) return;
    await Store.wipe(); location.reload();
  },
};

// ------------------------------------------------------------------ feuilles
function importSheet(found, errors) {
  const accOpts = (sel) => S.accounts.map((a) => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${esc(a.name)}</option>`).join("") + `<option value="new" ${sel === "new" ? "selected" : ""}>Nouveau compte…</option>`;
  const items = found.map((f) => {
    const m = M.matchAccount(S, f.res);
    return { ...f, acc: m ? m.id : "new", name: f.res.bank || f.file.replace(/\.[^.]+$/, ""), type: f.res.type };
  });
  const body = items.map((it, i) => {
    const ds = it.res.tx.map((t) => t.d).sort();
    return `<div class="section"><div class="section-h"><span class="cap">${esc(it.file)}${it.res.sheet && it.res.sheet !== it.file ? " · " + esc(it.res.sheet) : ""}</span></div><div class="group">
      <div class="row"><div class="main"><div class="t">${plural(it.res.tx.length, "opération")}</div><div class="s">du ${fmtDate(ds[0])} au ${fmtDate(ds[ds.length - 1])}${it.res.bank ? " · " + esc(it.res.bank) : ""}</div></div>
      ${it.res.balance ? `<div class="v"><div class="s">solde</div>${eur(it.res.balance.bal)}</div>` : ""}</div>
      <div class="field"><label>Compte</label><select data-imp="${i}" data-k="acc">${accOpts(it.acc)}</select></div>
      <div class="newacc ${it.acc === "new" ? "" : "hidden"}" data-new="${i}">
        <div class="field"><label>Nom</label><input data-imp="${i}" data-k="name" value="${esc(it.name)}"></div>
        <div class="field"><label>Type</label><select data-imp="${i}" data-k="type">${["courant", "joint", "livret"].map((t) => `<option value="${t}" ${t === it.type ? "selected" : ""}>${ACCOUNT_TYPES[t].label}</option>`).join("")}</select></div>
      </div></div></div>`;
  }).join("") + (errors.length ? section("Fichiers non lus", errors.map((e) => `<div class="row s">${esc(e)}</div>`).join("")) : "");
  const sh = openSheet(plural(items.length, "relevé trouvé", "relevés trouvés"), body, {
    doneLabel: "Importer",
    done: () => {
      let added = 0, dup = 0, repl = 0;
      for (const it of items) {
        let acc = S.accounts.find((a) => a.id === it.acc);
        if (!acc) acc = M.createAccount(S, { name: it.name || "Compte", type: it.type, bank: it.res.bank, ident: it.res.ident });
        const r = M.importTx(S, acc, it.res);
        added += r.added; dup += r.dup; repl += r.replaced;
      }
      M.linkInternal(S);
      ui.tab = "home";
      commit(`${plural(added, "opération ajoutée", "opérations ajoutées")}${dup ? ` · ${dup} déjà là` : ""}${repl ? ` · ${repl} saisies remplacées` : ""}`);
      const nb = S.accounts.filter((a) => !a.anchor && a.type !== "invest" && a.type !== "credit");
      if (nb.length) setTimeout(() => balanceSheet(nb[0], "Le relevé n’indique pas le solde. Quel est le solde actuel de ce compte dans ton app bancaire ?"), 400);
    },
  });
  sh.addEventListener("input", (e) => {
    const el = e.target, i = el.dataset.imp;
    if (i == null) return;
    items[i][el.dataset.k] = el.value;
    if (el.dataset.k === "acc") sh.querySelector(`[data-new="${i}"]`).classList.toggle("hidden", el.value !== "new");
  });
}

function txSheet(t) {
  if (!t) return;
  const kw = suggestKeyword(t.l);
  const sh = openSheet("Opération", `<div style="text-align:center;padding:4px 16px 18px">
      <div class="big num ${amountCls(t.a)}" style="font-size:34px;font-weight:700">${signedEur(t.a)}</div>
      <div style="margin-top:4px">${esc(t.l)}</div><div class="foot" style="margin:2px 0 0">${relDay(t.d)} · ${esc(accName(t.acc))}${t.src === "applepay" ? " · Apple Pay" : t.src === "main" ? " · saisie à la main" : ""}</div></div>
    <div class="section"><div class="section-h"><span class="cap">Catégorie</span></div>${catGrid(t.c)}</div>
    ${t.src === "import" ? section("", `<label class="row"><div class="main"><div class="t">Toujours classer « ${esc(kw)} » ici</div><div class="s">Pour les prochaines fois et les opérations déjà là</div></div>
      <span class="switch"><input type="checkbox" name="rule" checked><i></i></span></label>`) : ""}
    <div class="section"><button class="btn danger" data-a="delTx" data-id="${t.id}">Supprimer l’opération</button></div>`, {
    doneLabel: "OK",
    done: () => {
      const c = document.querySelector(".sheet").dataset.cat;
      if (c && c !== t.c) {
        M.setCategory(S, t, c);
        const r = document.querySelector('.sheet [name="rule"]');
        const n = r && r.checked ? M.addRule(S, kw, c) : 0;
        commit(n ? `Classée, et ${plural(n, "autre opération", "autres opérations")} aussi` : "Classée");
      }
    },
  });
  sh.dataset.cat = t.c;
}
A.delTx = (d) => {
  const t = S.tx.find((x) => x.id === d.id);
  if (t.src === "import" && !confirm("Supprimer cette opération ? Elle reviendra si tu réimportes le même relevé.")) return;
  S.tx = S.tx.filter((x) => x.id !== d.id); closeSheet(); commit("Opération supprimée");
};

function amountField(v = "") {
  return `<div class="section" style="margin-bottom:12px"><input class="amount-input" name="a" type="text" inputmode="decimal" placeholder="0,00 €" value="${v}" autocomplete="off"></div>`;
}
function expenseSheet() {
  const accs = S.accounts.filter((a) => a.type === "courant" || a.type === "joint");
  const sh = openSheet("Nouvelle dépense", amountField() + section("", `<div class="field"><label>Libellé</label><input name="l" placeholder="Ex. Boulangerie" autocapitalize="sentences"></div>
    <div class="field"><label>Date</label><input name="d" type="date" value="${todayStr()}"></div>
    ${accs.length > 1 ? `<div class="field"><label>Compte</label><select name="acc">${accs.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join("")}</select></div>` : ""}`)
    + `<div class="section"><div class="section-h"><span class="cap">Catégorie</span></div>${catGrid("", spendCats)}</div>`, {
    doneLabel: "Ajouter",
    done: () => {
      const a = parseAmount(sheetVal("a"));
      if (!a) { toast("Indique un montant"); return false; }
      const c = document.querySelector(".sheet").dataset.cat || "";
      const l = sheetVal("l") || M.cat(S, c || "autre").name;
      M.addManual(S, { d: sheetVal("d") || todayStr(), l, a, c, acc: sheetVal("acc") || undefined });
      commit("Dépense ajoutée");
    },
  });
  setTimeout(() => sh.querySelector('[name="a"]').focus(), 350);
}

function plannedSheet(p = null) {
  const sh = openSheet(p ? "Dépense prévue" : "Prévoir une dépense", amountField(p ? Math.abs(p.a).toFixed(2).replace(".", ",") : "") +
    section("", `<div class="field"><label>Libellé</label><input name="l" placeholder="Ex. Garage" value="${esc(p ? p.l : "")}"></div>
    <div class="field"><label>Date</label><input name="d" type="date" value="${p ? p.d : addDays(todayStr(), 7)}"></div>`,
    { foot: "Elle est comptée dans « Il te restera à la paie ». Quand la vraie dépense arrive (Apple Pay ou relevé), elle la remplace." })
    + `<div class="section"><div class="section-h"><span class="cap">Catégorie</span></div>${catGrid(p ? p.c : "", spendCats)}</div>`
    + (p ? `<div class="section"><button class="btn danger" data-a="delPlanned" data-id="${p.id}">Supprimer</button></div>` : ""), {
    doneLabel: p ? "OK" : "Ajouter",
    done: () => {
      const a = parseAmount(sheetVal("a"));
      if (!a) { toast("Indique un montant"); return false; }
      const c = document.querySelector(".sheet").dataset.cat || "autre";
      const item = { id: p ? p.id : uid(), d: sheetVal("d") || todayStr(), l: sheetVal("l") || M.cat(S, c).name, a: -Math.abs(a), c };
      S.planned = S.planned.filter((x) => x.id !== item.id).concat(item);
      commit(p ? "Modifiée" : "Dépense prévue ajoutée");
    },
  });
  if (p) sh.dataset.cat = p.c || "";
}
A.delPlanned = (d) => { S.planned = S.planned.filter((x) => x.id !== d.id); closeSheet(); commit("Supprimée"); };

function catBudgetSheet(id) {
  const c = M.cat(S, id);
  const p = M.periods(S)[ui.pIdx];
  const ops = M.periodOps(S, p).filter((t) => t.c === id).sort((a, b) => (a.d < b.d ? 1 : -1));
  openSheet(c.name, section("Budget par période", `<div class="field"><label>Montant</label><input name="b" type="text" inputmode="decimal" placeholder="aucun" value="${c.budget || ""}"><span class="muted">€</span></div>`)
    + (ops.length ? section("Opérations de la période", ops.map(txRow).join("")) : ""), {
    done: () => { const b = parseAmount(sheetVal("b")); const cc = S.categories.find((x) => x.id === id); cc.budget = isNaN(b) ? 0 : Math.abs(b); commit(); },
  });
}

function fixedSheet(key) {
  const f = M.recurring(S).find((r) => r.key === key);
  if (!f) return;
  const ops = S.tx.filter((t) => t.src === "import" && M.cat && norm(t.l).includes(norm(f.name).split(" ")[0])).slice(-6).reverse();
  openSheet(f.name, section("", `<div class="row"><div class="main">Montant</div><div class="v">${eur(f.amount)}</div></div>
    <div class="row"><div class="main">Rythme</div><div class="v muted">${f.rhythm}</div></div>
    <div class="row"><div class="main">Prochain</div><div class="v muted">${relDay(f.next)}</div></div>`)
    + (ops.length ? section("Derniers passages", ops.map(txRow).join("")) : "")
    + `<div class="section"><button class="btn danger" data-a="ignoreFixed" data-k="${esc(key)}">Ce n’est pas une charge fixe</button></div>`);
}
A.ignoreFixed = (d) => { S.fixed.ignore.push(d.k); closeSheet(); commit("Retirée des charges fixes"); };

function balanceSheet(acc, msg = "") {
  openSheet("Solde de " + acc.name, amountField(acc.anchor ? String(M.balanceAt(S, acc)).replace(".", ",") : "") + section("", `<div class="field"><label>À la date du</label><input name="d" type="date" value="${todayStr()}"></div>`,
    { foot: msg || "Le solde affiché dans ton app bancaire. L’app le met ensuite à jour avec les opérations." }), {
    done: () => {
      const v = parseAmount(sheetVal("a"));
      if (isNaN(v)) { toast("Indique un montant"); return false; }
      acc.anchor = { date: sheetVal("d") || todayStr(), bal: v, src: "saisi", at: Date.now() };
      commit("Solde enregistré");
    },
  });
}

function accountSheet(acc = null) {
  const isNew = !acc;
  const a = acc || { name: "", type: "livret", bank: "" };
  const types = Object.entries(ACCOUNT_TYPES).filter(([k]) => k !== "credit" || S.features.credit).filter(([k]) => k !== "invest" || S.features.invest);
  let body = section("", `<div class="field"><label>Nom</label><input name="name" value="${esc(a.name)}" placeholder="Ex. Livret A"></div>
    <div class="field"><label>Type</label><select name="type">${types.map(([k, t]) => `<option value="${k}" ${k === a.type ? "selected" : ""}>${t.label}</option>`).join("")}</select></div>
    <div class="field"><label>Banque</label><input name="bank" value="${esc(a.bank || "")}" placeholder="facultatif"></div>`);
  if (!isNew && a.type === "invest") {
    const ps = S.positions.filter((p) => p.acc === a.id);
    body += section("Lignes", ps.map((p) => {
      const v = (p.qty || 0) * (p.price || 0), pv = p.pru ? v - p.qty * p.pru : null;
      return `<button class="row" data-a="position" data-id="${p.id}"><div class="main"><div class="t">${esc(p.name)}</div><div class="s">${p.qty} × ${p.price ? eur(p.price) : "cours ?"}${p.symbol ? " · " + esc(p.symbol) : ""}</div></div>
        <div class="v">${eur0(v)}${pv != null ? `<div class="s ${pv >= 0 ? "pos" : "bad"}">${signedEur(pv, 0)}</div>` : ""}</div>${I.chev}</button>`;
    }).join("") + `<button class="row" data-a="position" data-acc="${a.id}"><div class="main" style="color:var(--accent)">Ajouter une action ou un fonds</div></button>`);
  } else if (!isNew && a.type === "credit") {
    const L = a.loan || {};
    body += section("Le prêt", `<div class="field"><label>Montant emprunté</label><input name="lamount" inputmode="decimal" value="${L.amount || ""}" placeholder="200 000"></div>
      <div class="field"><label>Taux</label><input name="lrate" inputmode="decimal" value="${L.rate ?? ""}" placeholder="3,5"><span class="muted">%</span></div>
      <div class="field"><label>Durée</label><input name="lmonths" inputmode="numeric" value="${L.months ? L.months / 12 : ""}" placeholder="25"><span class="muted">ans</span></div>
      <div class="field"><label>1re échéance</label><input name="lstart" type="date" value="${L.start || ""}"></div>`,
    { foot: (() => { const ls = M.loanStatus(L); return ls ? `Mensualité ${eur(ls.payment)} · ${ls.paid} payées, ${ls.left} restantes · capital restant dû ${eur0(ls.crd)}.` : "Le capital restant dû se calcule tout seul chaque mois."; })() });
  } else if (!isNew) {
    const b = M.balanceAt(S, a);
    body += section("", `<button class="row" data-a="setBalance" data-id="${a.id}"><div class="main"><div class="t">Solde</div><div class="s">${a.anchor ? "indiqué au " + fmtDate(a.anchor.date) + " (" + (a.anchor.src || "") + ")" : "inconnu"}</div></div>
      <div class="v">${b == null ? "à indiquer" : eur(b)}</div>${I.chev}</button>`);
  }
  if (!isNew) body += `<div class="section"><button class="btn danger" data-a="delAccount" data-id="${a.id}">Supprimer ce compte</button></div>`;
  openSheet(isNew ? "Nouveau compte" : a.name, body, {
    doneLabel: isNew ? "Ajouter" : "OK",
    done: () => {
      const name = sheetVal("name");
      if (!name) { toast("Donne un nom au compte"); return false; }
      const target = acc || M.createAccount(S, { name, type: sheetVal("type") });
      target.name = name; target.type = sheetVal("type"); target.bank = sheetVal("bank");
      if (target.type === "credit" && sheetVal("lamount") !== undefined && document.querySelector('.sheet [name="lamount"]')) {
        target.loan = { amount: parseAmount(sheetVal("lamount")) || 0, rate: parseAmount(sheetVal("lrate")) || 0, months: Math.round((parseAmount(sheetVal("lmonths")) || 0) * 12), start: sheetVal("lstart") };
      }
      commit(isNew ? "Compte ajouté" : "Enregistré");
      if (isNew && ["credit", "invest"].includes(target.type)) setTimeout(() => accountSheet(target), 400);
      else if (isNew) setTimeout(() => balanceSheet(target), 400);
    },
  });
}
A.delAccount = (d) => {
  const a = S.accounts.find((x) => x.id === d.id);
  const n = S.tx.filter((t) => t.acc === a.id).length;
  if (!confirm(`Supprimer « ${a.name} »${n ? ` et ses ${n} opérations` : ""} ?`)) return;
  S.accounts = S.accounts.filter((x) => x.id !== a.id); S.tx = S.tx.filter((t) => t.acc !== a.id); S.positions = S.positions.filter((p) => p.acc !== a.id);
  closeSheet(); commit("Compte supprimé");
};

A.position = (d) => {
  const p = d.id ? S.positions.find((x) => x.id === d.id) : { id: uid(), acc: d.acc, name: "", symbol: "", qty: "", pru: "", price: "" };
  const isNew = !d.id;
  const sh = openSheet(isNew ? "Nouvelle ligne" : p.name, section("", `<div class="field"><label>Nom</label><input name="pname" value="${esc(p.name)}" placeholder="Ex. Air Liquide" autocomplete="off"></div>
      <div id="symres"></div>
      <div class="field"><label>Symbole</label><input name="symbol" value="${esc(p.symbol || "")}" placeholder="trouvé tout seul" autocapitalize="characters"></div>
      <div class="field"><label>Quantité</label><input name="qty" inputmode="decimal" value="${p.qty}"></div>
      <div class="field"><label>Prix de revient</label><input name="pru" inputmode="decimal" value="${p.pru}" placeholder="facultatif"><span class="muted">€</span></div>
      <div class="field"><label>Cours actuel</label><input name="price" inputmode="decimal" value="${p.price}" placeholder="mis à jour tout seul"><span class="muted">€</span></div>`,
    { foot: "Écris le nom de l’action : l’app propose le bon symbole et va chercher le cours (clé Twelve Data dans Réglages). Sans clé, tu peux saisir le cours toi-même." })
    + (isNew ? "" : `<div class="section"><button class="btn danger" data-a="delPosition" data-id="${p.id}">Supprimer la ligne</button></div>`), {
    doneLabel: isNew ? "Ajouter" : "OK",
    done: async () => {
      p.name = sheetVal("pname"); p.symbol = sheetVal("symbol").toUpperCase(); p.qty = parseAmount(sheetVal("qty")) || 0;
      p.pru = parseAmount(sheetVal("pru")) || ""; p.mic = sh.dataset.mic || p.mic || "";
      const pr = parseAmount(sheetVal("price"));
      if (!isNaN(pr)) { p.price = pr; p.priceDate = todayStr(); }
      if (!p.name) { toast("Donne un nom"); return false; }
      if (p.symbol && S.priceApi.key) { try { p.price = await fetchPrice(p, S.priceApi.key); p.priceDate = todayStr(); } catch (e) { toast(e.message); } }
      if (isNew) S.positions.push(p);
      closeSheet(); commit("Enregistré");
      setTimeout(() => accountSheet(S.accounts.find((a) => a.id === p.acc)), 350);
      return false;
    },
  });
  let tm;
  sh.querySelector('[name="pname"]').addEventListener("input", (e) => {
    clearTimeout(tm);
    const q = e.target.value.trim();
    if (q.length < 2 || !S.priceApi.key) return;
    tm = setTimeout(async () => {
      try {
        const res = (await searchSymbol(q, S.priceApi.key)).slice(0, 6);
        sh.querySelector("#symres").innerHTML = res.map((r, i) => `<button class="row" data-a="pickSym" data-i="${i}"><div class="main"><div class="t">${esc(r.name)}</div><div class="s">${esc(r.symbol)} · ${esc(r.exchange)} · ${esc(r.currency)}</div></div></button>`).join("");
        sh._sym = res;
      } catch {}
    }, 400);
  });
};
A.pickSym = (d, el) => {
  const sh = el.closest(".sheet"), r = sh._sym[+d.i];
  sh.querySelector('[name="symbol"]').value = r.symbol; sh.querySelector('[name="pname"]').value = r.name; sh.dataset.mic = r.mic || "";
  sh.querySelector("#symres").innerHTML = "";
};
A.delPosition = (d) => { const p = S.positions.find((x) => x.id === d.id); S.positions = S.positions.filter((x) => x.id !== d.id); closeSheet(); commit("Ligne supprimée"); setTimeout(() => accountSheet(S.accounts.find((a) => a.id === p.acc)), 350); };

function catsSheet() {
  openSheet("Catégories", section("", S.categories.map((c) => `<div class="field">${catIc(c)}<input data-cat="${c.id}" data-k="name" value="${esc(c.name)}" style="text-align:left">
    <input data-cat="${c.id}" data-k="budget" inputmode="decimal" value="${c.budget || ""}" placeholder="budget" style="max-width:90px"><span class="muted">€</span></div>`).join(""),
  { foot: "Le budget est par période de paie. Laisse vide pour ne pas en fixer." })
    + section("", `<div class="field"><input name="newcat" placeholder="Nouvelle catégorie" style="text-align:left"></div>`), {
    done: () => {
      document.querySelectorAll(".sheet [data-cat]").forEach((e) => {
        const c = S.categories.find((x) => x.id === e.dataset.cat);
        if (e.dataset.k === "name" && e.value.trim()) c.name = e.value.trim();
        if (e.dataset.k === "budget") { const b = parseAmount(e.value); c.budget = isNaN(b) ? 0 : Math.abs(b); }
      });
      const n = sheetVal("newcat");
      if (n) S.categories.splice(S.categories.length - 3, 0, { id: "c" + uid(), name: n, color: ["#34A853", "#5E6AD2", "#E0567F", "#1E9BB5", "#F08A24", "#8E5CD9"][S.categories.length % 6], budget: 0 });
      commit("Enregistré");
    },
  });
}
function rulesSheet() {
  openSheet("Règles", section("", `<div class="field"><input name="kw" placeholder="Mot du libellé, ex. PICARD" style="text-align:left" autocapitalize="characters"></div>`,
    { foot: "Choisis la catégorie puis touche Ajouter. Une règle s’applique à toutes les opérations dont le libellé contient ce mot." })
    + `<div class="section">${catGrid("")}</div>`
    + section("Règles (les premières gagnent)", S.rules.slice(0, 400).map((r, i) => `<div class="row"><div class="main"><div class="t">${esc(r.kw)}</div><div class="s">${esc(M.cat(S, r.cat).name)}</div></div>
      <button class="iconbtn" style="color:var(--red)" data-a="delRule" data-i="${i}" aria-label="Supprimer">−</button></div>`).join("")), {
    doneLabel: "Ajouter",
    done: () => {
      const c = document.querySelector(".sheet").dataset.cat, kw = sheetVal("kw");
      if (!kw || !c) { toast("Écris un mot et choisis une catégorie"); return false; }
      const n = M.addRule(S, kw, c); commit(`Règle ajoutée${n ? ` · ${plural(n, "opération reclassée", "opérations reclassées")}` : ""}`);
    },
  });
}
A.delRule = (d) => { S.rules.splice(+d.i, 1); Store.save(S); rulesSheet(); };

function applePayHelpSheet() {
  const cats = S.categories.filter(spendCats).map((c) => c.name).join(", ");
  openSheet("Raccourci Apple Pay", `<div class="section"><div class="group" style="padding:14px 16px">
    <p style="margin-top:0"><b>Ce qu’il fait :</b> à chaque paiement Apple Pay, il note le montant et le commerçant. Commerçant déjà connu → rangé tout seul. Nouveau → un petit menu te demande la catégorie, une seule fois.</p>
    <p><b>1. Créer le raccourci</b> (app Raccourcis → + ) nommé <code>Paiement Apple Pay</code> :</p>
    <ol class="steps">
      <li><b>Obtenir le fichier</b> <code>Raccourcis/commercants.json</code> (désactiver « Afficher le sélecteur », ne pas échouer s’il manque).</li>
      <li><b>Obtenir la valeur</b> de la clé « Commerçant de l’entrée du raccourci » dans ce fichier.</li>
      <li><b>Si</b> la valeur n’a aucune valeur → <b>Choisir dans le menu</b> avec : ${esc(cats)}. Puis <b>Définir la valeur</b> du dictionnaire et <b>Enregistrer le fichier</b> (remplacer) <code>commercants.json</code>.</li>
      <li><b>Formater la date</b> actuelle : personnalisé <code>yyyy-MM-dd HH:mm</code>.</li>
      <li><b>Texte</b> : <code>Date;Montant;Commerçant;Catégorie</code> (avec les variables).</li>
      <li><b>Ajouter au fichier texte</b> <code>Raccourcis/paiements-apple-pay.txt</code>, nouvelle ligne.</li>
    </ol>
    <p><b>2. L’automatisation</b> : Raccourcis → Automatisation → + → <b>Transaction</b> → choisis ta carte → « Exécuter immédiatement » → raccourci <code>Paiement Apple Pay</code>.</p>
    <p><b>3. Dans l’app</b> : Accueil → « Récupérer mes paiements Apple Pay » → iCloud Drive → Raccourcis → <code>paiements-apple-pay.txt</code>. Déjà récupérés = ignorés.</p>
    <p style="margin-bottom:0"><b>Widget</b> : sur l’écran d’accueil, ajoute le widget Raccourcis et mets-y « Ouvrir ${APP_NAME} ».</p>
    </div></div><p class="foot">Je te ferai un guide pas à pas avec captures quand on l’installera ensemble.</p>`);
}

// ------------------------------------------------------------------ événements
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a]");
  if (!el || el.disabled) return;
  const fn = A[el.dataset.a];
  if (fn) { e.preventDefault(); fn(el.dataset, el); }
});
document.addEventListener("input", (e) => {
  const k = e.target.dataset.in;
  if (!k) return;
  const v = e.target.value;
  if (k === "q") { ui.q = v; ui.opsLimit = 150; const pos = e.target.selectionStart; rerender(); const i = document.querySelector('[data-in="q"]'); i.focus(); i.setSelectionRange(pos, pos); return; }
  if (k === "payDay") S.pay.day = Math.min(31, Math.max(1, +v || 1));
  if (k === "payKw") S.pay.kw = v;
  if (k === "jointBudget") S.joint.budget = parseAmount(v) || 0;
  if (k === "priceKey") S.priceApi.key = v.trim();
  Store.save(S);
});
document.addEventListener("change", (e) => {
  if (e.target.dataset.in === "payModeSel") { S.pay.mode = e.target.value; Store.save(S); rerender(); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

// ------------------------------------------------------------------ démarrage
(async () => {
  S = await Store.load();
  if (S.profile && !S.features.patrimoine && !S.features.joint) S.features = { ...PROFILES[S.profile].features };
  render();
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();

// accès pour les tests
window.__app = { get state() { return S; }, render, A };
