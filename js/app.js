// Interface : écrans, feuilles modales, actions.
import {
  esc, eur, eur0, signedEur, todayStr, addDays, relDay, longDate, monthLabel, shiftMonth, plural, norm, uid,
  suggestKeyword, prettyLabel, fmtDate, daysBetween, MONTHS_S, merchantKey,
} from "./util.js";
import { PROFILES, ACCOUNT_TYPES, defaultCategories, defaultRules, NEW_CATS_017, ruleKw, MOVE_RULES } from "./defaults.js";
import { readBankFile, parseAmount } from "./parse.js";
import { analyse, diagnose, mergeParts } from "./importer.js";
import * as M from "./model.js";
import * as Store from "./store.js";
import * as Cloud from "./cloud.js";
import * as JS from "./jointsync.js";
import { parseApplePay, searchSymbol, fetchQuote, fxToEur, freeListing } from "./extras.js";
import { icon, CAT_ICONS, CAT_COLORS } from "./icons.js";
import { isPdf, readPdf } from "./pdf.js";

const APP_NAME = "Carnet";
function theme() { try { return localStorage.getItem("carnet-theme") || "auto"; } catch { return "auto"; } }
function applyTheme() {
  const t = theme(), r = document.documentElement;
  r.classList.toggle("dark", t === "dark"); r.classList.toggle("light", t === "light");
  const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { if (t === "auto") m.setAttribute("content", /dark/.test(m.media) ? "#000000" : "#F2F2F7"); else m.setAttribute("content", dark ? "#000000" : "#F2F2F7"); });
}
const appFoot = () => `<div class="appfoot"><img src="icons/carnet2-192.png" alt=""><b>${APP_NAME}</b><span>version ${VERSION} · fait pour ${Object.values(PROFILES).map((p) => esc(p.name)).join(" et ")}</span></div>`;
export const VERSION = "0.90";   // à augmenter à chaque mise à jour (et dans sw.js)
const BANKS = ["Caisse d’Épargne", "Crédit Agricole", "LCL", "Revolut", "BNP Paribas", "Société Générale", "La Banque Postale", "Crédit Mutuel", "Boursorama", "Autre"];
const BLUE = "#0990A1", GREEN = "#289B69", ORANGE = "#DA8A34", RED = "#D34232", INDIGO = "#656AAD";
let S = null;
const ui = { tab: "home", page: null, q: "", acc: "all", pIdx: null, jMonth: null, statsView: "trends", opsLimit: 150, diag: [] };
const app = document.getElementById("app");

// ------------------------------------------------------------------ petits morceaux
const ic = (c, cls = "") => `<span class="ic ${cls}" style="--c:${c.color}">${icon(c.icon || "dots")}</span>`;
const cat = (id) => M.cat(S, id);
const chev = `<svg class="chev" viewBox="0 0 8 13" width="8" height="13" aria-hidden="true"><path d="M1.5 1.5 6.5 6.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
const accName = (id) => (S.accounts.find((a) => a.id === id) || {}).name || "—";
const amountCls = (a) => (a > 0 ? "pos" : "");
const me = () => PROFILES[S.profile];
const noUnit = (s) => s.replace(/ €$/, "");

function titlebar(title, { pre = "", acts = "", back = "" } = {}) {
  return `<div class="nav${back ? "" : " flat"}">${back ? `<div class="left"><button class="back" data-a="back">${icon("chevl", 20, 2.6)}${esc(back)}</button></div>` : ""}<div class="small-title">${esc(title)}</div></div>
    ${pre ? `<div class="pre">${pre}</div>` : ""}<div class="titlebar"><h1 class="large">${esc(title)}</h1><div class="acts">${acts}</div></div>`;
}
const avatarBtn = () => `<button class="circle glass" data-a="openPage" data-k="settings" aria-label="Réglages">${esc(me().name[0])}</button>`;
const eyeBtn = () => `<button class="circle glass" data-a="privacy" aria-label="${S.privacy ? "Afficher les montants" : "Masquer les montants"}">${icon(S.privacy ? "eyeoff" : "eye", 20, 2)}</button>`;
const plusBtn = (a, label) => `<button class="circle glass" data-a="${a}" aria-label="${label}">${icon("plus", 20, 2.4)}</button>`;

function section(title, body, { action = "", foot = "", cap = false } = {}) {
  return `<div class="section">${title ? `<div class="section-h">${cap ? `<span class="cap">${esc(title)}</span>` : `<h2>${esc(title)}</h2>`}${action}</div>` : ""}
  <div class="group">${body}</div>${foot ? `<p class="foot">${foot}</p>` : ""}</div>`;
}
/** Carte façon « Santé » : titre coloré + icône, puis contenu. */
function hcard(color, ico, title, right, inner, action = "") {
  const open = action ? `button class="hc" ${action}` : `div class="hc"`;
  return `<${open} style="--c:${color}"><div class="hc-h">${icon(ico, 17, 2.2)}<span>${esc(title)}</span>${right ? `<span class="r">${right}</span>` : ""}${action ? chev : ""}</div>${inner}</${action ? "button" : "div"}>`;
}
const kpi = (v, unit = "") => `<div class="kpi">${v}${unit ? `<small>${unit}</small>` : ""}</div>`;
function txRow(t) {
  const c = cat(t.c);
  const src = t.src === "applepay" ? " · Apple Pay" : t.src === "main" ? " · saisie" : "";
  const tags = (t.tags || []).map((g) => " #" + g).join("");
  return `<button class="row ind" data-a="tx" data-id="${t.id}">${ic(c)}
    <div class="main"><div class="t">${esc(prettyLabel(t.l))}</div><div class="s">${esc(c.name)}${src}${esc(tags)}</div></div>
    <div class="v ${amountCls(t.a)}">${signedEur(t.a)}</div></button>`;
}
function bar(pct, color = "var(--green)", mark = null) {
  return `<div class="bar"><i style="width:${Math.max(0, Math.min(100, pct * 100))}%;background:${color}"></i>${mark != null ? `<b style="left:${Math.min(100, mark * 100)}%"></b>` : ""}</div>`;
}
const budgetColor = (r, progress) => (r > 1 ? RED : r > progress + 0.1 ? ORANGE : GREEN);
function donut(parts, size = 150, sw = 18, center = "") {
  const r = (size - sw) / 2, circ = 2 * Math.PI * r, tot = parts.reduce((s, p) => s + p.v, 0) || 1;
  let off = 0, arcs = "";
  for (const p of parts) {
    const L = (circ * p.v) / tot;
    arcs += `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${p.color}" stroke-width="${sw}" stroke-dasharray="${Math.max(L - 3, 0.5).toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
    off += L;
  }
  if (!parts.length) arcs = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--fill)" stroke-width="${sw}"/>`;
  return `<div class="donut" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}" role="img" aria-label="Répartition">${arcs}</svg><div class="in">${center}</div></div>`;
}
function bars(items, color, height = 56) {
  const max = Math.max(1, ...items.map((x) => x.v));
  return `<div class="bars" style="--c:${color}">${items.map((x) => `<div class="b ${x.on ? "on" : ""}"><div style="height:${height}px;display:flex;align-items:flex-end"><i style="height:${Math.max(3, (x.v / max) * height)}px;width:${x.w || 14}px"></i></div><span>${esc(x.l)}</span></div>`).join("")}</div>`;
}
function spark(vals, color = GREEN, h = 66) {
  if (vals.length < 2) return "";
  const w = 300, min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(h - 6 - ((v - min) / span) * (h - 12)).toFixed(1)}`).join(" ");
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="width:100%;height:${h}px" role="img" aria-label="Évolution">
    ${[0.2, 0.5, 0.8].map((y) => `<line x1="0" x2="${w}" y1="${h * y}" y2="${h * y}" stroke="var(--sep)" stroke-dasharray="2 3"/>`).join("")}
    <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}
const shortDay = (d) => { const n = daysBetween(todayStr(), d); return n === 0 ? "aujourd’hui" : n === 1 ? "demain" : +d.slice(8, 10) + " " + MONTHS_S[+d.slice(5, 7) - 1]; };
function banner(color, ico, t, s, attrs) {
  return `<button class="banner" ${attrs}><span class="ic round" style="--c:${color}">${icon(ico, 18, 2.2)}</span><div class="main" style="flex:1;min-width:0"><div class="t">${esc(t)}</div><div class="s">${esc(s)}</div></div>${chev}</button>`;
}

// ------------------------------------------------------------------ bienvenue
function screenWelcome(step = 1) {
  if (step === 1) {
    return `<div class="welcome"><img class="logo" src="icons/carnet2-192.png" alt="">
      <h1>${APP_NAME}</h1><p>Nos comptes à deux, simplement : ce qu’il nous reste chaque mois, notre épargne, notre prêt.</p>
      <div class="section"><div class="group">
        ${Object.entries(PROFILES).map(([k, p]) => `<button class="row" data-a="pickProfile" data-k="${k}"><div class="main"><div class="t">Je suis ${esc(p.name)}</div></div>${chev}</button>`).join("")}
      </div></div>
      <div class="section"><button class="btn tinted" data-a="cloudRestore">${icon("down", 20)} Récupérer mes données en ligne</button>
      <button class="link" data-a="restore" style="display:block;margin:14px auto 0;min-height:44px;font-weight:600">Restaurer depuis un fichier</button></div></div>`;
  }
  return `<div class="welcome"><h1>Ta paie</h1><p>Le budget se calcule d’une paie à la suivante.</p>
    <div class="seg">${[["fixe", "Date fixe"], ["auto", "Elle varie"], ["mois", "Du 1er au 31"]].map(([k, l]) =>
      `<button data-a="payMode" data-k="${k}" class="${S.pay.mode === k ? "on" : ""}">${l}</button>`).join("")}</div>
    ${S.pay.mode === "fixe" ? `<div class="section"><div class="group"><div class="field"><label for="pd">Jour de paie</label>
      <input id="pd" type="number" inputmode="numeric" min="1" max="31" value="${S.pay.day}" data-in="payDay"></div></div>
      <p class="foot">Si la paie arrive un peu avant (week-end), l’app prend la vraie date.</p></div>` : ""}
    ${S.pay.mode === "auto" ? `<p class="foot" style="margin:0 32px 24px;text-align:center">L’app repère ta paie dans tes relevés et devine la date de la suivante.</p>` : ""}
    <div class="section"><button class="btn" data-a="welcomeBank">Continuer</button></div></div>`;
}
const bankList = (action) => `<div class="section"><div class="group">${BANKS.map((b) => `<button class="row" data-a="${action}" data-k="${esc(b)}"><div class="main"><div class="t">${esc(b)}</div></div>${S.mainBank === b ? icon("check", 20, 2.6, BLUE) : chev}</button>`).join("")}</div>
  <p class="foot">Celle où arrive ta paie. L’app s’en sert pour ranger tes dépenses saisies à la main et pour t’expliquer comment récupérer tes relevés.</p></div>`;
function screenWelcomeBank() {
  return `<div class="welcome"><h1>Ta banque principale</h1><p>Où est ton compte courant ?</p>${bankList("pickBank")}</div>`;
}

// ------------------------------------------------------------------ Résumé
function weekSpend() {
  const t = todayStr(), dow = (new Date(t + "T12:00").getDay() + 6) % 7, mon = addDays(t, -dow);
  const ids = M.personalIds(S);
  const days = "LMMJVSD".split("").map((l, i) => ({ l, v: 0, on: i === dow }));
  for (const x of S.tx) {
    if (!ids.has(x.acc) || x.a >= 0 || ["interne", "change", "dd", "epargne", "placements"].includes(x.c) || x.d < mon || x.d > addDays(mon, 6)) continue;
    days[daysBetween(mon, x.d)].v -= x.a;
  }
  return { days, total: days.reduce((s, d) => s + d.v, 0) };
}

function screenHome() {
  const name = me().name;
  const date = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  let h = titlebar("Résumé", { pre: esc(date.charAt(0).toUpperCase() + date.slice(1)), acts: eyeBtn() + avatarBtn() });
  if (!S.accounts.length) {
    return h + `<div class="empty"><span class="ic" style="--c:${BLUE}">${icon("doc")}</span><h3>Bonjour ${esc(name)}</h3>
      <p>Télécharge le relevé de chaque compte sur l’app de ta banque (CSV, Excel ou PDF), puis importe-les ici, tous d’un coup.</p></div>
      <div class="section"><button class="btn" data-a="import">${icon("down", 20)} Importer mes relevés</button></div>
      <div class="section"><button class="btn tinted" data-a="addAccount">Ajouter un compte à la main</button></div>
      <p class="foot" style="text-align:center;opacity:.7">${APP_NAME} · version ${VERSION}</p>`;
  }
  // bandeaux
  const pb = M.pendingBilan(S);
  if (pb) h += banner(GREEN, "star", "Le mois est terminé", `Voir le bilan de ${pb.title.toLowerCase()}`, `data-a="bilan" data-k="${pb.id}"`);
  if (!S.mainBank) h += banner(INDIGO, "bank", "Quelle est ta banque principale ?", "Celle où arrive ta paie", `data-a="askBank"`);
  const todo = M.toClassify(S);
  if (todo.length) { const n = todo.reduce((x, g) => x + g.n, 0); h += banner(BLUE, "tag", `${plural(n, "dépense", "dépenses")} à classer`, `${plural(todo.length, "commerçant inconnu", "commerçants inconnus")} · l’app retiendra ton choix`, `data-a="classify"`); }
  if (M.importDue(S)) h += banner(BLUE, "bell", "C’est le moment d’importer tes relevés", `Rappel du ${S.reminderDay} de chaque mois`, `data-a="import"`);
  for (const al of M.subAlerts(S).slice(0, 2)) {
    h += banner(ORANGE, "play", al.kind === "prix" ? `${al.name} : le prix change` : `Nouvel abonnement : ${al.name}`,
      al.kind === "prix" ? `${eur(al.from)} → ${eur(al.to)} par mois · toucher pour masquer` : `${eur(al.to)} par mois · toucher pour masquer`, `data-a="ackSub" data-k="${esc(al.key)}"`);
  }
  const f = M.forecast(S);
  if (f.missing.length) {
    const a = S.accounts.find((x) => x.name === f.missing[0]);
    h += banner(ORANGE, "bank", `Solde de « ${f.missing[0]} » inconnu`, "Indique-le pour un prévisionnel juste", `data-a="setBalance" data-id="${a.id}"`);
  }
  h += `<div class="sum"><div class="lbl">Reste jusqu’à la paie</div><div class="big ${f.left < 0 ? "bad" : ""}">${eur0(f.left)}</div>
    <div class="per">soit <b class="num">${eur0(Math.max(0, f.perDay))} par jour</b> · paie ${f.nextPay ? "le " + longDate(f.nextPay) : "en fin de mois"}</div>
    ${f.overdraft ? `<div class="per">avec ${eur0(f.overdraft)} de découvert · banque ${eur0(f.balance)}</div>` : ""}</div>`;
  {
    const pc = M.payCountdown(S);
    h += pc.set
      ? hcard(GREEN, "card", "Ma paie", `reçu ${eur0(pc.got)}`, `${kpi(eur0(pc.left), "restants")}${bar(pc.got ? Math.max(0, pc.left) / pc.got : 0, pc.left < 0 ? RED : GREEN)}
        <div class="s" style="margin-top:6px">${eur0(pc.spent)} dépensés${pc.saved ? ` · ${eur0(pc.saved)} mis de côté` : ""} depuis le ${longDate(pc.period.start)}</div>`, `data-a="payIn"`)
      : hcard(GREEN, "card", "Ma paie", "", `<div class="s">Écris combien tu as touché ce mois-ci : ça se décompte tout seul à chaque dépense.</div>`, `data-a="payIn"`);
  }
  // dépenses de la semaine
  const wk = weekSpend();
  const out = f.period ? M.totals(S, f.period).out : 0;
  h += hcard(BLUE, "pie", "Dépenses", "Cette semaine", `<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px">${kpi(noUnit(eur0(wk.total)), "€")}
    <div class="s num" style="text-align:right">${eur0(out)} depuis la paie</div></div><div style="margin-top:10px">${bars(wk.days, BLUE)}</div>`, `data-a="tab" data-k="stats"`);
  // à venir
  const up = upcoming(f);
  h += hcard(ORANGE, "cal", "À venir avant la paie", up.length ? String(up.length) : "", (up.length ? up.slice(0, 6).map(upRow).join("")
    + (up.length > 6 ? `<button class="link" data-a="allUpcoming" style="font-weight:600;min-height:40px">Voir tout (${up.length})</button>` : "")
    : `<div class="s">Rien de prévu. Ajoute tes prochaines dépenses pour un prévisionnel juste.</div>`)
    + `<button class="link" data-a="addPlanned" style="margin-top:8px;font-weight:600;min-height:44px">+ Ajouter (une fois ou tous les mois)</button>`);
  // joint
  const j = M.jointMonth(S);
  if (j.accs.length) {
    const r = j.budget ? j.spent / j.budget : 0;
    h += hcard("#33A46E", "cart", "Courses · compte joint", monthLabel(todayStr().slice(0, 7)).split(" ")[0],
      `<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px">${kpi(noUnit(eur0(j.left)), "€ restants")}<span class="s num">sur ${eur0(j.budget)}</span></div>${bar(r, r > 1 ? RED : r > 0.85 ? ORANGE : "#33A46E")}`, `data-a="tab" data-k="joint"`);
  }
  // objectifs
  if (S.goals.length) {
    h += hcard(INDIGO, "target", "Objectifs", String(S.goals.length), S.goals.slice(0, 2).map((g) => {
      const st = M.goalStatus(g);
      return `<div style="margin:6px 0 10px"><div style="display:flex;justify-content:space-between;font-size:15px;margin-bottom:6px"><span>${esc(g.name)}</span><span class="num muted">${eur0(g.saved)} / ${eur0(g.target)}</span></div>${bar(st.pct, g.color || INDIGO)}</div>`;
    }).join(""), `data-a="openPage" data-k="goals"`);
  }
  const wait = (S.reimb || []).filter((r) => !r.done);
  if (wait.length) {
    h += hcard("#33A194", "back", "Remboursements attendus", eur0(wait.reduce((s, r) => s + r.a, 0)),
      wait.slice(0, 3).map((r) => `<div class="mini"><span class="n">${esc(r.l)} <span>· depuis le ${longDate(r.d)}</span></span><span class="a pos">${signedEur(r.a)}</span></div>`).join(""), `data-a="openPage" data-k="reimb"`);
  }
  h += `<div style="height:12px"></div>` + section("", `<button class="row ind" data-a="applePay">${ic({ color: "#1C1C1E", icon: "card" })}<div class="main"><div class="t">Récupérer mes paiements Apple Pay</div>
    <div class="s">Notés par le raccourci</div></div>${chev}</button>`);
  const last = S.accounts.map((a) => a.lastImport).filter(Boolean).sort().pop();
  h += `<div class="section"><button class="btn" data-a="import">${icon("down", 20)} Importer les relevés du mois</button>
    ${last ? `<p class="foot" style="text-align:center">Opérations connues jusqu’au ${longDate(last, true)}</p>` : ""}</div>
    <p class="foot" style="text-align:center;opacity:.7">${APP_NAME} · version ${VERSION}</p>`;
  return h;
}

// ------------------------------------------------------------------ Opérations
function screenOps() {
  let h = titlebar("Opérations", { acts: avatarBtn() });
  h += `<label class="search">${icon("search", 18, 2.2)}<input type="search" placeholder="Rechercher, ou #étiquette" value="${esc(ui.q)}" data-in="q" enterkeyhint="search" aria-label="Rechercher"></label>`;
  const accs = S.accounts.filter((a) => a.type === "courant" || a.type === "joint" || a.type === "livret");
  if (accs.length > 1) h += `<div class="chips">${[["all", "Tous"], ...accs.map((a) => [a.id, a.name])].map(([k, l]) =>
    `<button data-a="opsAcc" data-k="${k}" class="${ui.acc === k ? "on" : ""}">${esc(l)}</button>`).join("")}</div>`;
  const q = ui.q.trim();
  const tagQ = q.startsWith("#") ? norm(q.slice(1)) : null, nq = norm(q);
  let list = S.tx.filter((t) => (ui.acc === "all" || t.acc === ui.acc) && (!q || (tagQ != null ? (t.tags || []).some((g) => norm(g).startsWith(tagQ))
    : norm(t.l + " " + cat(t.c).name + " " + t.a.toFixed(2).replace(".", ",") + " " + (t.tags || []).join(" ")).includes(nq))))
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  if (!list.length) return h + `<div class="empty"><span class="ic" style="--c:${BLUE}">${icon("list")}</span><h3>${q ? "Aucun résultat" : "Aucune opération"}</h3><p>${q ? "" : "Importe un relevé depuis le résumé."}</p></div>`;
  if (tagQ != null) h += `<p class="foot" style="margin:-6px 20px 14px">Total pour ${esc(q)} : <b class="num">${eur(-list.reduce((s, t) => s + t.a, 0))}</b> de dépenses</p>`;
  const total = list.length;
  list = list.slice(0, ui.opsLimit);
  const byDay = {};
  for (const t of list) (byDay[t.d] = byDay[t.d] || []).push(t);
  for (const [d, ts] of Object.entries(byDay)) {
    const sum = ts.reduce((s, t) => s + t.a, 0);
    h += section(relDay(d), ts.map(txRow).join(""), { cap: true, action: `<span class="cap num">${signedEur(sum)}</span>` });
  }
  if (total > list.length) h += `<div class="section"><button class="btn tinted" data-a="moreOps">Voir plus (${total - list.length})</button></div>`;
  return h;
}

// ------------------------------------------------------------------ Stats
function screenStats() {
  let h = titlebar("Stats", { acts: (isSimple() ? plusBtn("import", "Importer des relevés") : "") + avatarBtn() });
  if (isSimple()) {
    const todo = M.toClassify(S);
    if (todo.length) { const n = todo.reduce((x, g) => x + g.n, 0); h += banner(BLUE, "tag", `${plural(n, "dépense", "dépenses")} à classer`, `${plural(todo.length, "commerçant inconnu", "commerçants inconnus")} · des stats plus justes`, `data-a="classify"`); }
    if (S.tx.length) h += banner(INDIGO, "down", "Ajouter mes relevés", `Les mois passés, quand tu veux · dernier : ${fmtDate(S.tx.reduce((x, t) => (t.d > x ? t.d : x), ""))}`, `data-a="import"`);
  }
  const ps = M.months(S);
  if (!ps.length || !S.tx.length) return h + `<div class="empty"><span class="ic" style="--c:${BLUE}">${icon("pie")}</span><h3>Pas encore de stats</h3><p>Envoie les relevés de tes mois passés (CSV, Excel ou PDF) : l’app en tire tes moyennes, tes catégories et tes habitudes.</p></div>`
    + (isSimple() ? `<div class="section"><button class="btn" data-a="import">${icon("down", 20)} Importer mes relevés</button></div>` : "") + tools();
  return h + statsTrends();
}

const TR_N = [[1, "Dernier mois"], [3, "3 mois"], [6, "6 mois"], [12, "1 an"]];
function statsTrends() {
  const N = ui.trN || 6, NL = N === 1 ? "dernier mois" : N === 12 ? "1 an" : N + " mois";
  const tr = M.trends(S, todayStr(), N);
  let h = `<div class="seg">${TR_N.map(([n, l]) => `<button class="${n === N ? "on" : ""}" data-a="trN" data-k="${n}">${l}</button>`).join("")}</div>`;
  const last = tr.past[tr.past.length - 1];
  const diff = last && tr.avgOut && N > 1 ? Math.round(((last.t.out - tr.avgOut) / tr.avgOut) * 100) : null;
  h += `<div class="sum"><div class="lbl">${N === 1 ? `Dépenses de ${esc(((last || {}).title || "").toLowerCase())}` : `Dépenses moyennes · ${NL}`}</div>
    <div><span class="big">${eur0(tr.avgOut)}</span><span class="muted" style="font-size:17px;font-weight:500"> / mois</span></div>
    ${diff != null ? `<div class="per">${esc(last.title)} : <b class="num ${diff <= 0 ? "pos" : "bad"}">${eur0(last.t.out)}, ${diff === 0 ? "pile ta moyenne" : `${Math.abs(diff)} % de ${diff < 0 ? "moins" : "plus"}`}</b></div>` : ""}</div>`;
  // mois par mois + moyenne
  const items = tr.past.map((p) => ({ l: p.short, v: p.t.out }));
  const max = Math.max(1, ...items.map((x) => x.v), tr.avgOut);
  const H = 100;
  if (items.length > 1) h += `<div class="hc" style="--c:${BLUE}"><div style="position:relative">
    <div class="bars" style="--c:${BLUE}">${items.map((x) => `<div class="b on"><div style="height:${H}px;display:flex;align-items:flex-end"><i style="width:24px;height:${Math.max(3, (x.v / max) * H)}px;border-radius:6px"></i></div><span>${esc(x.l)}</span></div>`).join("")}</div>
    ${tr.avgOut ? `<div style="position:absolute;left:0;right:0;top:${H - (tr.avgOut / max) * H}px;border-top:1.5px dashed ${ORANGE}"></div>` : ""}</div>
    <div style="font-size:12px;color:${ORANGE};font-weight:600;margin-top:8px">- - - moyenne ${eur0(tr.avgOut)}</div></div>`;
  // repères
  if (tr.past.length && tr.avgOut) {
    const srt = [...tr.past].sort((a, b) => b.t.out - a.t.out), hi = srt[0], lo = srt[srt.length - 1];
    const crs = tr.cats.find((x) => x.c === "courses"), ch = isSimple() ? M.chargesTotal(S) : 0;
    const mini = (n, a) => `<div class="mini"><span class="n">${n}</span><span class="a">${a}</span></div>`;
    h += hcard(INDIGO, "calc", "Repères", NL, mini("Par jour, en moyenne", eur0(tr.avgOut / 30.4))
      + (crs ? mini("Courses par semaine", eur0((crs.avg * 12) / 52)) : "")
      + (tr.past.length > 1 ? mini(`Mois le plus cher <span>· ${esc(hi.title.toLowerCase())}</span>`, eur0(hi.t.out)) + mini(`Mois le moins cher <span>· ${esc(lo.title.toLowerCase())}</span>`, eur0(lo.t.out)) : "")
      + mini("Sur un an à ce rythme", eur0(tr.avgOut * 12))
      + (ch && tr.avgInc ? mini("Charges fixes", `${eur0(ch)} · ${Math.round((ch / tr.avgInc) * 100)} % des rentrées`) : ""));
  }
  // épargne
  const m = Math.max(1, ...tr.past.map((x) => Math.max(x.t.inc, x.t.out)));
  h += hcard(GREEN, "coins", "Ce que tu mets de côté", NL, `<div style="display:flex;justify-content:space-between;align-items:flex-end">${kpi(String(Math.max(0, tr.rate)), "% de tes revenus")}
    <div class="s num" style="text-align:right">${eur0(tr.yearSaved)} épargnés<br>en ${todayStr().slice(0, 4)}</div></div>
    <div class="bars" style="margin-top:10px">${tr.past.map((p) => `<div class="b"><div style="height:70px;display:flex;align-items:flex-end;gap:3px"><i style="width:10px;height:${(p.t.inc / m) * 70}px;background:${GREEN}"></i><i style="width:10px;height:${(p.t.out / m) * 70}px;background:${BLUE}"></i></div><span>${esc(p.short)}</span></div>`).join("")}</div>
    <div style="display:flex;gap:14px;font-size:12px;margin-top:6px" class="muted"><span><b style="color:${GREEN}">●</b> Rentrées</span><span><b style="color:${BLUE}">●</b> Dépenses</span></div>`);
  // revenus
  const ps = M.primeStats(S);
  h += hcard("#33A194", "in", "Revenus moyens", "par mois", `<div class="mini"><span class="n">Salaire${S.features.primes ? " (primes comprises)" : ""}</span><span class="a">${eur0(tr.incBy.revenus)}</span></div>
    ${S.features.primes && ps.list.length ? `<div class="mini"><span class="n"><span>dont primes nettes</span></span><span class="a">${eur0(ps.avg6)}</span></div>` : ""}
    <div class="mini"><span class="n">CAF et autres aides</span><span class="a">${eur0(tr.incBy.aides)}</span></div>
    ${tr.incBy.autre >= 1 ? `<div class="mini"><span class="n">Autres rentrées</span><span class="a">${eur0(tr.incBy.autre)}</span></div>` : ""}`);
  // catégories : moyenne par mois, part des dépenses, dernier mois vs moyenne
  // le prêt est fixe : on montre la mensualité actuelle (dernier mois), pas une moyenne faussée par les débuts du prêt
  const lastCredit = last ? Math.max(0, last.t.byCat.credit || 0) : 0;
  const cats = tr.cats.map((x) => (x.c === "credit" && lastCredit ? { ...x, avg: lastCredit, fixed: true } : x)).sort((u, v) => v.avg - u.avg);
  if (cats.length) {
    const tot = cats.reduce((x, c) => x + c.avg, 0) || 1, mx = cats[0].avg || 1;
    h += section(`Par catégorie`, cats.slice(0, 8).map((x) => {
      const c = cat(x.c), lv = last ? Math.max(0, last.t.byCat[x.c] || 0) : 0, d = !x.fixed && N > 1 && x.avg > 0 && lv > 0 ? Math.round(((lv - x.avg) / x.avg) * 100) : null;
      return `<div class="row ind">${ic(c)}<div class="main"><div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><span class="t">${esc(c.name)}</span><span class="num" style="font-size:15px;font-weight:600">${eur0(x.avg)}</span></div>
        <div style="margin:6px 0 3px">${bar(x.avg / mx, c.color)}</div>
        <div class="s" style="display:flex;justify-content:space-between"><span>${x.fixed ? "fixe · " : ""}${Math.round((x.avg / tot) * 100)} % de tes dépenses</span>${d != null && d !== 0 ? `<b style="color:${d > 0 ? RED : GREEN}">${esc(last.short)} ${d > 0 ? "↑" : "↓"} ${Math.abs(d)} %</b>` : ""}</div></div></div>`;
    }).join(""), { foot: N > 1 ? "La flèche compare le dernier mois à ta moyenne." : "" });
  }
  const mers = tr.merchants.filter((x) => x.c !== "versjoint");
  if (mers.length) h += section("Où va ton argent", mers.map((x) => `<div class="row ind">${ic(cat(x.c))}<div class="main"><div class="t">${esc(prettyLabel(x.l))}</div><div class="s">${plural(x.n, "fois", "fois")} · ${NL}</div></div><div class="v">${eur0(x.total)}</div></div>`).join(""));
  // abonnements (maquette) : par mois, par an, et la liste
  const sub = M.subsSummary(S);
  if (sub.list.length) h += hcard("#8965B6", "play", "Abonnements", `${sub.list.length} en cours`, `<div>${kpi(noUnit(eur0(sub.perMonth)), "€ / mois")}</div><div class="s" style="margin:2px 0 8px">soit ${eur0(sub.perYear)} par an</div>`
    + sub.list.slice(0, 8).map((f) => `<div class="mini" data-a="fixed" data-k="${esc(f.key)}" role="button" tabindex="0">${ic(cat(f.c), "sm")}<span class="n">${esc(f.name)}</span><span class="a">${eur(f.perMonth)}</span></div>`).join(""));
  // habitudes
  if (tr.wd.some((v) => v > 0)) {
    const wdN = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
    const maxI = tr.wd.indexOf(Math.max(...tr.wd));
    h += hcard(ORANGE, "pie", "Tes habitudes", NL, `<div style="font-size:15px;margin-bottom:8px">Tu dépenses le plus le <b>${wdN[maxI]}</b>.</div>${bars(tr.wd.map((v, i) => ({ l: "LMMJVSD"[i], v, on: i === maxI, w: 18 })), ORANGE, 60)}`);
  }
  // étiquettes
  const tags = M.tagTotals(S);
  if (tags.length) h += section("Étiquettes", tags.slice(0, 6).map((g) => `<button class="row" data-a="searchTag" data-k="${esc(g.tag)}">${ic({ color: BLUE, icon: "tag" })}<div class="main"><div class="t">#${esc(g.tag)}</div><div class="s">${plural(g.n, "opération")}</div></div><div class="v">${eur0(g.total)}</div>${chev}</button>`).join(""));
  // année
  if (tr.year.prev) {
    const d = Math.round(((tr.year.cur - tr.year.prev) / tr.year.prev) * 100);
    h += hcard(GREEN, "in", "Cette année", `${todayStr().slice(0, 4)} vs ${+todayStr().slice(0, 4) - 1}`, `<div style="display:flex;gap:12px"><div style="flex:1">${kpi(noUnit(eur0(tr.year.cur)), "€")}<div class="s">dépensés à ce jour</div></div>
      <div style="flex:1"><div class="kpi" style="color:${d <= 0 ? GREEN : RED}">${d > 0 ? "+" : "−"}${Math.abs(d)} %</div><div class="s">par rapport à l’an dernier</div></div></div>`);
  }
  // mis à part (notaire, travaux…) : une simple ligne, le détail dans une fiche
  if (tr.excTx.length || tr.bigTx.length) {
    const excSum = tr.excTx.reduce((x, t) => x - t.a, 0);
    h += section("", `<button class="row ind" data-a="excSheet">${ic({ color: "#8772C8", icon: "star" })}<div class="main"><div class="t">Mis à part</div><div class="s">${tr.excTx.length ? `Notaire, travaux… · ${tr.excTx.length}` : ""}${tr.bigTx.length ? `${tr.excTx.length ? " · " : ""}${tr.bigTx.length} à vérifier` : ""}</div></div><div class="v">${tr.excTx.length ? eur0(excSum) : ""}</div>${chev}</button>`);
  }
  return h + tools();
}

function tools() {
  return `<div style="height:10px"></div>` + section("Outils", [
    ["goals", "target", INDIGO, "Objectifs", S.goals.length ? plural(S.goals.length, "objectif") : "Vacances, voiture, coussin de sécurité…"],
    ["sim", "calc", ORANGE, "Simulateur", "Combien de temps pour… / combien il me restera si…"],
    ...(S.features.primes ? [["primes", "star", GREEN, "Mes primes", "Montant brut chaque mois, net calculé"]] : []),
    ["bilans", "doc", BLUE, "Bilans des mois passés", "Un résumé à chaque paie"],
    ["reimb", "back", "#33A194", "Remboursements attendus", "Mutuelle, notes de frais, prêt à un ami"],
  ].map(([k, ico, c, t, s]) => `<button class="row ind" data-a="${k === "sim" ? "simulator" : "openPage"}" data-k="${k}">${ic({ color: c, icon: ico })}<div class="main"><div class="t">${t}</div><div class="s">${esc(s)}</div></div>${chev}</button>`).join(""));
}

// ------------------------------------------------------------------ Joint
function screenJoint() {
  const month = ui.jMonth || todayStr().slice(0, 7);
  const j = M.jointMonth(S, month);
  let h = titlebar("Compte joint", { acts: avatarBtn() });
  const addBtns = `<div class="section" style="display:flex;gap:10px"><button class="btn tinted" style="flex:1" data-a="jointAdd" data-k="out">${icon("minus", 18, 2.6)} Dépense</button>
    <button class="btn tinted" style="flex:1" data-a="jointAdd" data-k="in">${icon("plus", 18, 2.6)} Entrée</button></div>`;
  if (!j.accs.length) {
    return h + `<div class="empty"><span class="ic" style="--c:#33A46E">${icon("cart")}</span><h3>Pas encore de compte joint</h3><p>Ajoute vos dépenses et vos versements à la main, ou importe le relevé du compte joint (type « Compte joint »).</p></div>
      ${addBtns}<div class="section"><button class="btn" data-a="import">${icon("down", 20)} Importer un relevé</button></div>${jointFoot()}`;
  }
  h += `<div class="stepper"><button class="iconbtn" data-a="jMonth" data-k="-1" aria-label="Mois précédent">${icon("chevl", 18, 2.6)}</button><div class="ttl">${monthLabel(month)}</div>
    <button class="iconbtn" data-a="jMonth" data-k="1" aria-label="Mois suivant" ${month >= todayStr().slice(0, 7) ? "disabled style='opacity:.3'" : ""}>${icon("chev", 18, 2.6)}</button></div>`;
  // le reste = l'argent vraiment sur le joint : versements (+ ce qui restait le mois d'avant) − dépenses
  const r = j.avail > 0 ? j.spent / j.avail : j.spent > 0 ? 1 : 0;
  const src = j.carry ? `${eur0(j.inn)} versés + ${eur0(j.carry)} du mois d’avant` : "versés";
  h += `<div class="sum"><div class="lbl">Reste pour les courses</div><div class="big ${j.left < 0 ? "bad" : ""}">${eur0(j.left)}</div>
    <div class="per num">${eur0(j.spent)} dépensés sur <b>${eur0(Math.max(j.avail, 0))}</b> ${src}</div>
    <div style="margin-top:12px">${bar(Math.min(r, 1), r >= 1 ? RED : r > 0.85 ? ORANGE : "#33A46E")}</div>
    ${j.left <= 0 ? `<div class="per" style="margin-top:8px;color:var(--red);font-weight:600">${j.left < 0 ? "Le joint est à découvert : il faut le remettre à flot." : "Plus d’argent sur le joint : à remettre avant de nouvelles courses."}</div>` : ""}</div>`;
  h += addBtns;
  const outs = j.tx.filter((t) => t.a < 0);
  h += outs.length ? section("Courses du mois", outs.map(jointRow).join("")) : `<div class="empty"><p>Aucune dépense ce mois-ci.</p></div>`;
  const ins = j.tx.filter((t) => t.a > 0);
  h += hcard("#33A46E", "in", "Versements du mois", eur0(j.inn), ins.length ? ins.map((t) => { const who = t.who ? PROFILES[t.who].name : firstName(t.l); return `<div class="mini" ${t.src === "main" ? `data-a="jointEdit" data-id="${t.id}" role="button" tabindex="0"` : ""}><span class="ic sm round" style="--c:${/ANAIS/.test(norm(who)) ? "#CB637A" : BLUE}">${esc((who[0] || "?").toUpperCase())}</span><span class="n">${esc(who)} <span>· ${shortDay(t.d)}</span></span><span class="a pos">${signedEur(t.a)}</span></div>`; }).join("") : `<div class="s">Aucun versement ce mois-ci.</div>`);
  h += jointFoot();
  return h;
}

/** Partage du joint : état de la synchro avec l'autre téléphone. */
function jointFoot() {
  const other = Object.entries(PROFILES).find(([k]) => k !== S.profile)[1].name;
  if (!Cloud.enabled()) return `<p class="foot" style="margin-bottom:24px">Pour avoir le même joint sur vos deux téléphones, active la copie en ligne (Réglages) avec le même jeton et le même mot de passe chez toi et chez ${esc(other)}.</p>`;
  const st = jsync.err ? `<span class="bad">${esc(jsync.err)}</span>` : jsync.at ? `Partagé avec ${esc(other)} · à jour ${relTime(jsync.at)}` : `Partagé avec ${esc(other)}`;
  return `<p class="foot lk" style="margin-bottom:24px">${icon("links", 13, 2.4)}${st}</p>`;
}

/** Ligne du joint : qui a payé (si saisi à la main). */
function jointRow(t) {
  if (t.src !== "main") return txRow(t);
  const c = cat(t.c), who = t.who && PROFILES[t.who] ? PROFILES[t.who].name : "";
  return `<button class="row ind" data-a="jointEdit" data-id="${t.id}">${ic(c)}<div class="main"><div class="t">${esc(t.l)}</div><div class="s">${who ? esc(who) + " · " : ""}${esc(c.name)} · ${shortDay(t.d)}</div></div>
    <div class="v ${amountCls(t.a)}">${signedEur(t.a)}</div>${chev}</button>`;
}
const JOINT_CATS = ["courses", "sorties", "maison", "shopping", "sante", "voiture", "voyages", "autre"];
/** Ajouter / changer une dépense ou une entrée du compte joint, et dire qui (l'un de vous deux). */
function jointSheet(kind, t = null) {
  const out = t ? t.a < 0 : kind === "out";
  let who = (t && t.who) || S.profile || "emerick", c0 = (t && t.c) || "courses";
  const cats = JOINT_CATS.filter((id) => S.categories.some((c) => c.id === id));
  const sh = openSheet(t ? (out ? "Dépense du joint" : "Entrée du joint") : out ? "Nouvelle dépense" : "Nouvelle entrée", (!t && out ? scanBlock() : "") + amountField(t ? String(Math.abs(t.a)).replace(".", ",") : "")
    + section("", `<div class="field"><label>${out ? "Quoi" : "Libellé"}</label><input name="jl" value="${esc(t ? t.l : out ? "" : "Versement")}" placeholder="${out ? "Ex. Courses Carrefour" : "Versement"}"></div>
      <div class="field"><label>Date</label><input name="jd" type="date" value="${t ? t.d : todayStr()}"></div>`)
    + section(out ? "Payé par" : "Versé par", `<div class="seg" style="margin:0">${Object.entries(PROFILES).map(([k, p]) => `<button type="button" data-who="${k}" class="${k === who ? "on" : ""}">${esc(p.name)}</button>`).join("")}</div>`)
    + (out ? section("Catégorie", `<div class="chips" style="display:flex;flex-wrap:wrap;gap:8px;padding:4px 2px">${cats.map((id) => `<button type="button" class="chip ${id === c0 ? "on" : ""}" data-cat="${id}">${esc(cat(id).name)}</button>`).join("")}</div>`) : "")
    + (t ? `<div class="section"><button class="btn danger" data-a="jointDel" data-id="${t.id}">Supprimer</button></div>` : ""), {
    done: () => {
      const v = Math.abs(num(sheetVal("a", sh)));
      if (!v) { toast("Indique un montant"); return false; }
      let acc = S.accounts.find((a) => a.type === "joint" && !a.closed);
      if (!acc) acc = M.createAccount(S, { name: "Compte joint", type: "joint" });
      const x = t || { id: uid(), acc: acc.id, src: "main", m: true };
      Object.assign(x, { d: sheetVal("jd", sh) || todayStr(), a: out ? -v : v, l: sheetVal("jl", sh) || (out ? "Dépense" : "Versement"), c: out ? c0 : "versjoint", who });
      if (!t) S.tx.push(x);
      ui.jMonth = x.d.slice(0, 7);
      commit(t ? "Enregistré" : out ? "Dépense ajoutée" : "Entrée ajoutée");
    },
  });
  sh.querySelectorAll("[data-who]").forEach((b) => b.addEventListener("click", () => { who = b.dataset.who; sh.querySelectorAll("[data-who]").forEach((x) => x.classList.toggle("on", x === b)); }));
  sh.querySelectorAll("[data-cat]").forEach((b) => b.addEventListener("click", () => { c0 = b.dataset.cat; sh.querySelectorAll("[data-cat]").forEach((x) => x.classList.toggle("on", x === b)); }));
  wireScan(sh, { l: "jl", d: "jd", onCat: (c) => { const b = sh.querySelector(`[data-cat="${c}"]`); if (b) b.click(); } });
}

/** « Virement de : ANAÏS ALICE MARIE B… » → « Anaïs » : juste le prénom de qui a versé. */
function firstName(label) {
  const L = norm(label).replace(/^(VIREMENT|VIR)( INST(ANTANE)?| SEPA)?( RECU)?( DE)?\s*:?\s*|^PAIEMENT ENVOYE PAR\s+|^FROM\s+/, "").replace(/^(M\.?|MR|MME|MLLE|MONSIEUR|MADAME|MADEMOISELLE)\s+/, "");
  const w = (L.match(/[A-Z][A-Z'-]*/) || [""])[0];
  if (!w) return prettyLabel(label);
  const known = Object.values(PROFILES).find((p) => norm(p.name) === w);
  return known ? known.name : w.toLowerCase().replace(/(^|[-'])([a-z])/g, (m, x, c) => x + c.toUpperCase());
}

// ------------------------------------------------------------------ Patrimoine
function screenPatrimoine() {
  const nw = M.netWorth(S);
  let h = titlebar(isSimple() ? "Épargne" : "Patrimoine", { acts: plusBtn("addAccount", "Ajouter un compte") + avatarBtn() });
  const hist = Object.entries(S.history || {}).sort();
  const prev = hist.length > 1 ? hist[hist.length - 2][1].net : null;
  h += `<div class="sum" style="margin-bottom:8px"><div class="lbl">Mes économies</div><div class="big">${eur0(nw.net)}</div>
    <div class="per">${prev != null ? `<b class="num ${nw.net - prev >= 0 ? "pos" : "bad"}">${signedEur(nw.net - prev, 0)}</b> depuis ${monthLabel(hist[hist.length - 2][0]).toLowerCase()}` : "La courbe se construit mois après mois."}</div>
    ${nw.locked ? `<div style="display:flex;gap:10px;margin-top:12px"><div class="group" style="flex:1;padding:10px 12px"><div class="s">Dispo tout de suite</div><div class="num" style="font-size:20px;font-weight:700;color:${GREEN}">${eur0(nw.net - nw.locked)}</div></div>
      <div class="group" style="flex:1;padding:10px 12px"><div class="s lk">${icon("lock", 13, 2.4)}Bloquée</div><div class="num" style="font-size:20px;font-weight:700">${eur0(nw.locked)}</div></div></div>` : ""}</div>`;
  if (hist.length > 1) h += `<div style="margin:0 16px 4px">${spark(hist.map(([, v]) => v.net), nw.net >= (prev || 0) ? GREEN : RED)}</div>
    <div style="display:flex;justify-content:space-between;margin:0 18px 18px" class="s">${[hist[0], hist[Math.floor(hist.length / 2)], hist[hist.length - 1]].map(([mm]) => `<span>${MONTHS_S[+mm.slice(5, 7) - 1]}</span>`).join("")}</div>`;
  else h += `<div style="height:10px"></div>`;
  // ordre fixe : épargne, actions, puis espèces (dans chaque groupe, du plus gros au plus petit)
  const groups = [["livret", "Livrets et poches", "coins", BLUE], ["invest", "Actions et placements", "trend", GREEN], ["especes", "Espèces", "cash", "#33A46E"]];
  groups.push(["credit", "Prêt immobilier", "key", "#5569A0"]);
  for (const [type, label, ico, color] of groups) {
    if (type === "credit") {
      for (const r of nw.rows.filter((x) => x.acc.type === "credit")) h += loanCard(r.acc);
      continue;
    }
    const rows = nw.rows.filter((r) => r.acc.type === type);
    if (!rows.length) continue;
    h += section(label, rows.map((r) => {
      const a = r.acc;
      let s = a.bank || (a.type === "livret" || a.type === "especes" ? "" : ACCOUNT_TYPES[a.type].label), extra = "";
      if (a.type === "invest") {
        const ps = S.positions.filter((p) => p.acc === a.id), cost = ps.reduce((x, p) => x + (p.pru ? p.qty * p.pru : 0), 0);
        s = plural(ps.length, "ligne");
        if (cost) { const g = ((r.value - cost) / cost) * 100; extra = `<div class="s" style="text-align:right;font-weight:600;color:${g >= 0 ? GREEN : RED}">${g >= 0 ? "+" : "−"}${Math.abs(g).toFixed(0)} %</div>`; }
      }
      if (a.auto && a.auto.amount) s += `${s ? " · " : ""}+${eur0(a.auto.amount)}/mois`;
      const lk = M.isLocked(a);
      if (a.type === "credit" && a.loan) { const ls = M.loanStatus(a.loan); if (ls) s = `${eur0(ls.payment)}/mois · fin ${monthLabel(ls.end).toLowerCase()}`; }
      if ((a.type === "courant" || a.type === "joint") && a.overdraft && r.value != null) s = `${eur0(r.value + Number(a.overdraft))} dispo · découvert ${eur0(a.overdraft)}`;
      if (a.type === "livret" && a.cap) s = Math.round(((r.value || 0) / a.cap) * 100) + " % du plafond";
      return `<button class="row ind" data-a="account" data-id="${a.id}">${ic({ color, icon: ico })}<div class="main"><div class="t">${esc(a.name)}</div>${lk || s ? `<div class="s${lk ? " lk" : ""}">${lk ? `${icon("lock", 13, 2.4)}bloquée${s ? " · " : ""}` : ""}${esc(s)}</div>` : ""}</div>
        <div class="v">${r.value == null ? `<span class="warn">à indiquer</span>` : eur0(r.value)}${extra}</div>${chev}</button>`;
    }).join(""), { action: `<span class="muted num" style="font-size:15px">${eur0(nw.by[type] || 0)}</span>` });
  }
  h += `<div class="section"><div class="section-h"><span class="cap">Ajouter</span></div><div class="addgrid">
    <button data-a="newSaving">${ic({ color: BLUE, icon: "coins" }, "round")}<span>Poche Revolut ou livret</span></button>
    ${S.features.invest ? `<button data-a="newPortfolio">${ic({ color: GREEN, icon: "trend" }, "round")}<span>Actions</span></button>` : ""}
    <button data-a="newPocket">${ic({ color: "#33A46E", icon: "cash" }, "round")}<span>Espèces</span></button>
    <button data-a="newLoan">${ic({ color: "#5569A0", icon: "key" }, "round")}<span>Prêt immo</span></button></div></div>`;
  const hid = S.accounts.filter((a) => a.hidden && !a.closed);
  if (hid.length) h += `<p class="foot" style="margin:0 20px 18px">Pas comptés ici : ${hid.map((a) => esc(a.name)).join(", ")}. Réglages → Comptes pour les remettre.</p>`;
  return h;
}

// ------------------------------------------------------------------ pages secondaires
function pageSettings() {
  let h = titlebar("Réglages", { back: "Retour" });
  h += section("Profil", `<div class="row"><div class="main">Connecté en tant que</div><div class="v muted">${esc(me().name)}</div></div>`);
  const th = theme();
  h += section("Apparence", `<div style="padding:10px 12px"><div class="seg" style="margin:0">${[["auto", "Auto"], ["light", "Clair"], ["dark", "Sombre"]].map(([k, l]) =>
    `<button data-a="setTheme" data-k="${k}" class="${th === k ? "on" : ""}">${l}</button>`).join("")}</div></div>`, { foot: "Auto : comme le téléphone (clair le jour, sombre le soir si l’iPhone est réglé ainsi)." });
  h += section("Mon départ", `${isSimple() ? `<button class="row" data-a="redoSetup"><div class="main">Refaire le départ</div><div class="v muted">salaire et charges</div>${chev}</button>` : ""}`,
  { foot: "Ton salaire et tes charges fixes de départ." });
  if (isSimple()) {
    if (S.features.invest) h += section("Cours de bourse", `<div class="field"><label for="pk2">Clé Twelve Data</label><input id="pk2" placeholder="à coller ici" value="${esc(S.priceApi.key)}" data-in="priceKey" autocomplete="off" autocapitalize="off"></div>`,
      { foot: "Gratuite sur twelvedata.com. Seul le symbole de l’action est envoyé pour connaître son cours." });
    h += cloudSection();
    h += section("Sauvegarde dans un fichier", `<button class="row" data-a="export"><div class="main">Exporter une sauvegarde</div>${chev}</button>
      <button class="row" data-a="restore"><div class="main">Restaurer une sauvegarde</div>${chev}</button>`);
    h += section("", `<button class="row" data-a="wipe"><div class="main bad">Tout effacer</div></button>`);
    return h + `${appFoot()}`;
  }
  h += section("Banque principale", `<button class="row" data-a="askBank"><div class="main">Banque</div><div class="v muted">${esc(S.mainBank || "à choisir")}</div>${chev}</button>`);
  h += section("Paie", `<div class="field"><label for="pm">Calcul</label><select id="pm" data-in="payModeSel">
      ${[["fixe", "Date fixe"], ["auto", "Repérée dans le relevé"], ["mois", "Du 1er au 31"]].map(([k, l]) => `<option value="${k}" ${S.pay.mode === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
    ${S.pay.mode === "fixe" ? `<div class="field"><label for="pd">Jour de paie</label><input id="pd" type="number" inputmode="numeric" min="1" max="31" value="${S.pay.day}" data-in="payDay"></div>` : ""}
    ${S.pay.mode === "auto" ? `<div class="field"><label for="pk">Mot-clé</label><input id="pk" placeholder="${esc(M.salaryInfo(S).kw || "automatique")}" value="${esc(S.pay.kw || "")}" data-in="payKw"></div>` : ""}`,
  { foot: "Le bilan du mois s’ouvre dès que la paie arrive." });
  h += section("Rappel d’import", `<div class="field"><label for="rd">Le</label><input id="rd" type="number" inputmode="numeric" min="1" max="28" value="${S.reminderDay}" data-in="reminderDay"><span class="muted">de chaque mois</span></div>
    <button class="row" data-a="reminderHelp"><div class="main">Recevoir une notification</div>${chev}</button>`,
  { foot: "Ce jour-là, le résumé te rappelle d’importer tes relevés. Pour une vraie notification, ajoute l’automatisation Raccourcis." });
  h += section("Comptes", S.accounts.map((a) => `<button class="row" data-a="account" data-id="${a.id}"><div class="main"><div class="t">${esc(a.name)}</div>
    <div class="s">${esc(ACCOUNT_TYPES[a.type].label)}${a.bank ? " · " + esc(a.bank) : ""}</div></div>${chev}</button>`).join("")
    + `<button class="row" data-a="addAccount"><div class="main" style="color:var(--accent)">Ajouter un compte</div></button>`);
  h += section("Classement", `<button class="row" data-a="openPage" data-k="cats"><div class="main">Catégories et budgets</div><div class="v muted">${S.categories.length}</div>${chev}</button>
    <button class="row" data-a="rules"><div class="main">Règles de classement</div><div class="v muted">${S.rules.length}</div>${chev}</button>`);
  h += section("Compte joint", `<div class="field"><label for="jb">Budget courses</label><input id="jb" type="number" inputmode="decimal" value="${S.joint.budget}" data-in="jointBudget"><span class="muted">€/mois</span></div>`);
  if (S.features.primes) h += section("Primes", `<div class="field"><label for="pc">Cotisations</label><input id="pc" inputmode="decimal" value="${S.primeRates.cotis}" data-in="primeCotis"><span class="muted">%</span></div>
    <div class="field"><label for="pp">Impôt à la source</label><input id="pp" inputmode="decimal" value="${S.primeRates.pas}" data-in="primePas"><span class="muted">%</span></div>`,
  { foot: "Net = brut − cotisations (environ 22 % pour un salarié du privé, 25 % pour un cadre) − ton taux de prélèvement à la source (sur ta fiche de paie)." });
  h += section("Apple Pay", `<button class="row" data-a="applePayHelp"><div class="main">Installer le raccourci Apple Pay</div>${chev}</button>
    <button class="row" data-a="applePay"><div class="main">Récupérer mes paiements</div>${chev}</button>`);
  if (S.features.invest) h += section("Cours de bourse", `<div class="field"><label for="pk2">Clé Twelve Data</label><input id="pk2" placeholder="à coller ici" value="${esc(S.priceApi.key)}" data-in="priceKey" autocomplete="off" autocapitalize="off"></div>`,
    { foot: "Gratuite sur twelvedata.com. Seul le symbole de l’action est envoyé pour connaître son cours." });
  h += section("Sauvegarde", `<button class="row" data-a="export"><div class="main">Exporter une sauvegarde</div>${chev}</button>
    <button class="row" data-a="restore"><div class="main">Restaurer une sauvegarde</div>${chev}</button>
    <button class="row" data-a="backups"><div class="main">Copies automatiques</div>${chev}</button>`,
  { foot: "Tout est enregistré dans ce téléphone. Exporte une sauvegarde dans Fichiers → iCloud Drive après chaque import du mois." });
  h += section("", `<button class="row" data-a="wipe"><div class="main bad">Tout effacer</div></button>`);
  h += `${appFoot()}`;
  return h;
}

function pageCats() {
  let h = titlebar("Catégories", { back: "Réglages", acts: plusBtn("catEdit", "Nouvelle catégorie") });
  h += section("", S.categories.map((c) => `<button class="row ind" data-a="catEdit" data-id="${c.id}">${ic(c)}<div class="main"><div class="t">${esc(c.name)}</div>
    <div class="s">${c.budget ? "Budget " + eur0(c.budget) + " par mois" : "Pas de budget"}</div></div>${chev}</button>`).join(""));
  return h;
}

function pageGoals() {
  let h = titlebar("Objectifs", { back: "Retour", acts: plusBtn("goal", "Nouvel objectif") });
  if (!S.goals.length) return h + `<div class="empty"><span class="ic" style="--c:${INDIGO}">${icon("target")}</span><h3>Un projet en tête ?</h3><p>Vacances, voiture, coussin de sécurité… L’app te dit combien mettre de côté chaque mois.</p></div>
    <div class="section"><button class="btn" data-a="goal">Créer un objectif</button></div>`;
  for (const g of S.goals) {
    const st = M.goalStatus(g);
    h += `<button class="hc" data-a="goal" data-id="${g.id}" style="--c:${g.color || INDIGO}"><div class="hc-h">${icon(g.icon || "target", 17, 2.2)}<span>${esc(g.name)}</span><span class="r">${g.date ? "pour " + monthLabel(g.date.slice(0, 7)).toLowerCase() : ""}</span>${chev}</div>
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px">${kpi(noUnit(eur0(g.saved)), "€")}<span class="s num">sur ${eur0(g.target)}</span></div>${bar(st.pct, g.color || INDIGO)}
      <div class="s" style="margin-top:8px">${st.done ? "Objectif atteint, bravo !" : st.perMonth != null ? `Mets <b class="num" style="color:var(--ink)">${eur0(st.perMonth)} par mois</b> pour y arriver à temps` : `Encore ${eur0(st.left)}`}</div></button>`;
  }
  return h;
}

function pagePrimes() {
  const st = M.primeStats(S);
  let h = titlebar("Mes primes", { back: "Retour", acts: plusBtn("prime", "Ajouter une prime") });
  h += `<div class="sum"><div class="lbl">Prime nette moyenne · 6 mois</div><div class="big">${eur0(st.avg6)}</div><div class="per num">${eur0(st.avgBrut6)} brut en moyenne · sur 12 mois ${eur0(st.avg12)} net</div></div>`;
  h += `<div class="stat3"><div><b>${eur0(st.yearNet)}</b><span>net en ${todayStr().slice(0, 4)}</span></div><div><b>${eur0(st.yearBrut)}</b><span>brut en ${todayStr().slice(0, 4)}</span></div><div><b>${st.list.length}</b><span>mois saisis</span></div></div>`;
  if (st.list.length > 1) h += `<div class="hc" style="--c:${GREEN}">${bars([...st.list].slice(0, 12).reverse().map((p, i, a) => ({ l: MONTHS_S[+p.month.slice(5, 7) - 1], v: p.net, on: i === a.length - 1, w: 16 })), GREEN, 80)}</div>`;
  h += st.list.length ? section("Mois par mois", st.list.map((p) => `<button class="row" data-a="prime" data-id="${p.id}"><div class="main"><div class="t">${monthLabel(p.month)}</div><div class="s num">${eur(p.brut)} brut${p.paid ? ` · reçue en ${monthLabel(p.paid).split(" ")[0].toLowerCase()}` : ""}</div></div><div class="v pos">${eur(p.net)}</div>${chev}</button>`).join(""),
    { foot: isSimple() ? "Ton salaire est saisi sans les primes : chaque prime s’ajoute en plus, dans Mon mois du mois où tu la reçois." : "Les primes sont déjà comprises dans ta paie : elles ne sont pas comptées une deuxième fois dans le budget." })
    : `<div class="section"><button class="btn" data-a="prime">Ajouter la prime du mois</button></div>`;
  return h;
}

function pageBilans() {
  let h = titlebar("Bilans", { back: "Retour" });
  const past = M.pastPeriods(S, 12).reverse();
  if (!past.length) return h + `<div class="empty"><p>Le premier bilan arrivera à la fin du mois.</p></div>`;
  h += section("", past.map((p) => `<button class="row" data-a="bilan" data-k="${p.id}"><div class="main"><div class="t">${esc(p.title)}</div><div class="s num">${eur0(p.t.out)} dépensés · ${signedEur(p.t.inc - p.t.out, 0)}</div></div>${chev}</button>`).join(""));
  return h;
}

function pageReimb() {
  let h = titlebar("Remboursements", { back: "Retour", acts: plusBtn("reimbAdd", "Ajouter") });
  const wait = S.reimb.filter((r) => !r.done), done = S.reimb.filter((r) => r.done).slice(-10).reverse();
  h += `<div class="sum"><div class="lbl">En attente</div><div class="big">${eur0(wait.reduce((s, r) => s + r.a, 0))}</div><div class="per">L’app les coche toute seule quand l’argent arrive sur un relevé.</div></div>`;
  if (wait.length) h += section("En attente", wait.map((r) => `<button class="row" data-a="reimbAdd" data-id="${r.id}"><div class="main"><div class="t">${esc(r.l)}</div><div class="s">depuis le ${longDate(r.d)}${r.from ? " · " + esc(r.from) : ""}</div></div><div class="v pos">${signedEur(r.a)}</div>${chev}</button>`).join(""));
  else h += `<div class="section"><button class="btn tinted" data-a="reimbAdd">Ajouter un remboursement attendu</button></div>`;
  if (done.length) h += section("Reçus", done.map((r) => `<div class="row"><div class="main"><div class="t">${esc(r.l)}</div><div class="s">reçu le ${longDate(r.doneDate || r.d)}</div></div><div class="v muted">${signedEur(r.a)}</div>${icon("check", 18, 2.6, GREEN)}</div>`).join(""));
  return h;
}

// ------------------------------------------------------------------ rendu
const SCREENS = { home: screenHome, ops: screenOps, stats: screenStats, joint: screenJoint, patrimoine: screenPatrimoine, smois: screenSMois, charges: screenCharges };
const PAGES = { settings: pageSettings, cats: pageCats, goals: pageGoals, primes: pagePrimes, bilans: pageBilans, reimb: pageReimb };
const TABS = { smois: ["Mon mois", "home"], charges: ["Charges", "doc"], home: ["Résumé", "home"], ops: ["Opérations", "list", "Opés"], stats: ["Stats", "pie"], joint: ["Joint", "cart"], patrimoine: ["Patrimoine", "bank", "Avoirs"] };
const TAB_ICONS = { smois: "month", charges: "sheet", stats: "bars", joint: "links", patrimoine: "stack" };
const tabLabel = (k) => { const t = isSimple() && k === "patrimoine" ? ["Épargne", "coins", "Épargne"] : [...TABS[k]]; if (isSimple()) t[1] = TAB_ICONS[k] || t[1]; return t; };
const tabs = () => (isSimple() ? ["smois", "charges", "stats", ...(S.features.joint ? ["joint"] : []), "patrimoine"] : ["home", "ops", "stats", "joint", ...(S.features.patrimoine ? ["patrimoine"] : [])]);

function render() {
  document.body.classList.toggle("discret", !!S.privacy);
  if (!S.profile || ui.welcome) {
    app.innerHTML = ui.welcome === 3 ? screenWelcomeBank() : screenWelcome(ui.welcome || 1);
    document.querySelector(".tabbar")?.remove();
    return;
  }
  if (isSimple() && !M.simpleState(S).setup) {
    app.innerHTML = screenSetup();
    document.querySelector(".tabbar")?.remove();
    return;
  }
  if (!tabs().includes(ui.tab)) ui.tab = tabs()[0];
  const y = lockY != null ? lockY : window.scrollY;
  app.innerHTML = ui.page ? PAGES[ui.page]() : SCREENS[ui.tab]();
  let tb = document.querySelector(".tabbar");
  if (!tb) { tb = document.createElement("nav"); tb.className = "tabbar"; tb.setAttribute("aria-label", "Onglets"); document.body.appendChild(tb); }
  tb.innerHTML = `<div class="tabs"><span class="pill"></span>${tabs().map((k) => `<button data-a="tab" data-k="${k}" class="${!ui.page && ui.tab === k ? "on" : ""}" aria-current="${!ui.page && ui.tab === k ? "page" : "false"}">${icon(tabLabel(k)[1], 24, 1.8)}<span class="lg">${tabLabel(k)[0]}</span><span class="sm">${tabLabel(k)[2] || tabLabel(k)[0]}</span></button>`).join("")}</div>
    ${isSimple() ? "" : `<button class="fab" data-a="addExpense" aria-label="Ajouter une dépense">${icon("plus", 26, 2.4)}</button>`}`;
  placePill(tb);
  if (lockY != null) { if (!ui.keepScroll) lockY = 0; } else window.scrollTo(0, ui.keepScroll ? y : 0);
  ui.keepScroll = false;
  onScroll();
}
// ------------------------------------------------------------------ onglets : pastille glissante
function placePill(tb, x = null) {
  const bar = tb.querySelector(".tabs"), pill = bar.querySelector(".pill");
  const btns = [...bar.querySelectorAll("button")];
  const on = btns.find((b) => b.classList.contains("on"));
  const w = (on || btns[0]).offsetWidth;
  pill.style.width = w + "px";
  if (x == null) {
    if (!on) { pill.style.opacity = 0; return; }
    pill.style.opacity = 1;
    const target = on.offsetLeft;
    if (ui.pillX != null && ui.pillX !== target) {           // part de l'ancien onglet pour glisser jusqu'au nouveau
      pill.style.transition = "none"; pill.style.transform = `translateX(${ui.pillX}px)`;
      pill.offsetWidth; pill.style.transition = "";
    }
    pill.style.transform = `translateX(${target}px)`; ui.pillX = target;
  } else {
    pill.style.opacity = 1;
    const min = btns[0].offsetLeft, max = btns[btns.length - 1].offsetLeft;
    pill.style.transform = `translateX(${Math.max(min, Math.min(max, x - w / 2))}px)`;
  }
}
(() => {
  let drag = null;
  const btnAt = (bar, clientX) => { const bs = [...bar.querySelectorAll("button")]; return bs.find((b) => { const r = b.getBoundingClientRect(); return clientX >= r.left && clientX < r.right; }) || (clientX < bs[0].getBoundingClientRect().left ? bs[0] : bs[bs.length - 1]); };
  addEventListener("pointerdown", (e) => {
    const bar = e.target.closest && e.target.closest(".tabbar .tabs");
    if (!bar) return;
    drag = { bar, x0: e.clientX, moved: false, timer: setTimeout(() => start(e.clientX), 180) };
  });
  const start = (x) => { if (!drag) return; drag.active = true; drag.bar.classList.add("drag"); move(x); };
  const move = (x) => {
    const r = drag.bar.getBoundingClientRect();
    placePill(drag.bar.parentElement, x - r.left);
    const b = btnAt(drag.bar, x);
    drag.bar.querySelectorAll("button").forEach((x2) => x2.classList.toggle("hover", x2 === b));
    if (b !== drag.last) { drag.last = b; if (drag.active && navigator.vibrate) navigator.vibrate(5); }
  };
  addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.active && Math.abs(e.clientX - drag.x0) > 8) { clearTimeout(drag.timer); start(e.clientX); }
    if (drag.active) move(e.clientX);
  });
  const end = (e) => {
    if (!drag) return;
    const d = drag; drag = null; clearTimeout(d.timer);
    d.bar.classList.remove("drag");
    d.bar.querySelectorAll("button").forEach((x) => x.classList.remove("hover"));
    if (!d.active) return;                                   // simple toucher : le clic normal change d'onglet
    const b = btnAt(d.bar, e.clientX);
    d.suppress = true;
    suppressClick = Date.now();
    if (b && b.dataset.k !== ui.tab || ui.page) A.tab({ k: b.dataset.k }); else placePill(d.bar.parentElement);
  };
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
})();
let suppressClick = 0;
// pas de menu contextuel (loupe, copier…) quand on maintient le doigt sur la barre d'onglets
addEventListener("contextmenu", (e) => { if (e.target.closest && e.target.closest(".tabbar, button, .row, .hc")) e.preventDefault(); });

function rerender() { ui.keepScroll = true; render(); }
/** Bandeau du haut : seulement quand le grand titre est passé dessous (pas d'ombre sombre quand on est tout en haut). */
function onScroll() {
  const nav = document.querySelector(".nav");
  if (!nav) return;
  const h1 = document.querySelector("#app .titlebar h1");
  const navB = nav.getBoundingClientRect().bottom;
  const on = h1 ? h1.getBoundingClientRect().bottom < navB - 4 : window.scrollY > 44;
  nav.classList.toggle("scrolled", on && window.scrollY > 8);
}
window.addEventListener("scroll", onScroll, { passive: true });
for (const ev of ["scrollend", "touchend", "resize", "pageshow"]) window.addEventListener(ev, () => requestAnimationFrame(onScroll), { passive: true });
document.addEventListener("visibilitychange", () => requestAnimationFrame(onScroll));

function commit(msg) { M.snapshot(S); Store.save(S); rerender(); if (msg) toast(msg); }

// ------------------------------------------------------------------ feuilles (empilables)
function openSheet(title, body, { done = null, doneLabel = "OK", stack = false } = {}) {
  if (!stack) closeAll();
  const depth = document.querySelectorAll(".sheet").length;
  const scrim = document.createElement("div"); scrim.className = "scrim"; scrim.dataset.a = "closeSheet";
  const sh = document.createElement("div"); sh.className = "sheet"; sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", title);
  sh.style.zIndex = 41 + depth * 2; scrim.style.zIndex = 40 + depth * 2;
  if (depth) sh.style.top = `calc(var(--safe-t) + ${20 + depth * 12}px)`;
  sh._done = done;
  sh.innerHTML = `<div class="sh"><button class="iconbtn" data-a="closeSheet" aria-label="Fermer">${icon("x", 16, 2.6)}</button><h3>${esc(title)}</h3>
    ${done ? `<button class="iconbtn done" data-a="sheetDone">${doneLabel}</button>` : `<span style="min-width:44px"></span>`}</div>${body}`;
  document.body.append(scrim, sh);
  lockScroll();
  requestAnimationFrame(() => { scrim.classList.add("on"); sh.classList.add("on"); });
  return sh;
}
function topSheet() { const s = document.querySelectorAll(".sheet:not(.closing)"); return s[s.length - 1]; }
function closeSheet() {
  const sh = topSheet(); if (!sh) return;
  const sc = sh.previousElementSibling;
  sh.classList.add("closing");
  [sh, sc].forEach((e) => { if (e) { e.classList.remove("on"); setTimeout(() => e.remove(), 400); } });
  if (!topSheet()) { unlockScroll(); reloadIfUpdated(); }
}
function closeAll() { document.querySelectorAll(".sheet, .scrim").forEach((e) => e.remove()); unlockScroll(); reloadIfUpdated(); }
// Une nouvelle version arrivée pendant qu'une fiche était ouverte s'installe dès qu'on la ferme.
let updateReady = false;
function reloadIfUpdated() { if (updateReady) setTimeout(async () => { await Store.flush(); location.reload(); }, 420); }
// Bloque la page derrière une feuille (sur iPhone, overflow:hidden ne suffit pas : le clavier fait remonter la page).
let lockY = null;
function lockScroll() {
  if (lockY != null) return;
  lockY = window.scrollY;
  Object.assign(document.body.style, { position: "fixed", top: -lockY + "px", left: "0", right: "0" });
}
function unlockScroll() {
  if (lockY == null) return;
  const y = lockY; lockY = null;
  Object.assign(document.body.style, { position: "", top: "", left: "", right: "" });
  window.scrollTo(0, y);
}
// Quand le clavier se ferme, on remet la page en place (iOS la laisse parfois décalée).
document.addEventListener("focusout", (e) => {
  if (e.target.closest && e.target.closest(".sheet")) setTimeout(() => { if (!document.activeElement || !document.activeElement.closest(".sheet")) window.scrollTo(0, 0); }, 120);
});
let toastT;
function toast(text) {
  let t = document.querySelector(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.textContent = text;
  requestAnimationFrame(() => t.classList.add("on"));
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2800);
}
const sheetVal = (name, sh = topSheet()) => { const e = sh && sh.querySelector(`[name="${name}"]`); return e ? e.value.trim() : ""; };
const spendCats = (c) => !["revenus", "aides", "interne", "change", "dd"].includes(c.id);
function catGrid(sel, only = null) {
  return `<div class="cats" data-only="${only ? "spend" : ""}">${S.categories.filter((c) => !only || only(c)).map((c) =>
    `<button data-a="pickCat" data-id="${c.id}" class="${c.id === sel ? "on" : ""}" style="--accent:${c.color}">${ic(c, "round")}<span>${esc(c.name)}</span></button>`).join("")}
    <button data-a="catEdit" data-from="grid"><span class="ic round tint" style="--c:var(--accent)">${icon("plus", 17, 2.4)}</span><span style="font-weight:600;color:var(--accent)">Nouvelle</span></button></div>`;
}
function pickFile(accept, multiple = false) {
  return new Promise((res) => {
    // sur iPhone, le champ doit être dans la page, sinon Safari peut « oublier » le fichier choisi
    const i = document.createElement("input");
    i.type = "file"; if (accept) i.accept = accept; i.multiple = multiple;
    i.style.cssText = "position:fixed;left:-1000px;top:0;opacity:0";
    document.body.appendChild(i);
    i.addEventListener("change", () => { res([...i.files]); setTimeout(() => i.remove(), 1000); }, { once: true });
    i.click();
  });
}
const amountField = (v = "") => `<div class="section" style="margin-bottom:12px"><input class="amount-input" name="a" type="text" inputmode="decimal" placeholder="0,00 €" value="${v}" autocomplete="off" aria-label="Montant"></div>`;
const parseTags = (s) => [...new Set(String(s || "").split(/[\s,]+/).map((x) => x.replace(/^#/, "").trim().toLowerCase()).filter(Boolean))];
const num = (v) => { const n = parseAmount(v); return isNaN(n) ? 0 : n; };

// ------------------------------------------------------------------ actions
const A = {
  tab: (d) => { closeAll(); ui.page = null; ui.tab = d.k; if (d.k === "stats") ui.pIdx = null; render(); },
  openPage: (d) => { closeAll(); ui.page = d.k; render(); },
  back: () => { ui.page = ui.page === "cats" ? "settings" : null; render(); },
  closeSheet: () => closeSheet(),
  sheetDone: async () => { const sh = topSheet(); if (sh && sh._done && (await sh._done()) !== false) closeSheet(); },
  privacy: () => { S.privacy = !S.privacy; Store.save(S); rerender(); toast(S.privacy ? "Montants masqués" : "Montants affichés"); },
  opsAcc: (d) => { ui.acc = d.k; ui.opsLimit = 150; rerender(); },
  moreOps: () => { ui.opsLimit += 300; rerender(); },
  period: (d) => { ui.pIdx += +d.k; rerender(); },
  trN: (d) => { ui.trN = +d.k; rerender(); },
  // sortir une grosse dépense (et les autres du même bénéficiaire) des dépenses de vie
  setExc: (d) => {
    const t = S.tx.find((x) => x.id === d.id); if (!t) return;
    const k = merchantKey(t.l);
    for (const x of S.tx) if (x.a <= -100 && merchantKey(x.l) === k) { x.c = "exceptionnel"; x.m = 1; }
    commit("Mis à part");
    if (topSheet()) { closeAll(); setTimeout(() => A.excSheet(), 380); }
  },
  statsView: (d) => { ui.statsView = d.k; rerender(); },
  jMonth: (d) => { ui.jMonth = shiftMonth(ui.jMonth || todayStr().slice(0, 7), +d.k); rerender(); },
  searchTag: (d) => { ui.tab = "ops"; ui.page = null; ui.q = "#" + d.k; render(); },
  ackSub: (d) => { S.subsAck[d.k] = 1; commit("Noté"); },

  pickProfile: (d) => {
    S.profile = d.k; S.features = { ...PROFILES[d.k].features };
    if (d.k === "emerick") { S.pay = { mode: "fixe", day: 5, kw: "" }; S.reminderDay = 5; } else S.pay.mode = "auto";
    ui.welcome = isSimple() ? null : 2; if (isSimple()) { ui.setup = 1; S.features.patrimoine = true; } Store.save(S, true); render();
  },
  payMode: (d) => { S.pay.mode = d.k; Store.save(S, true); render(); },
  finishWelcome: () => { ui.welcome = null; Store.save(S); render(); },
  welcomeBank: () => { ui.welcome = 3; Store.save(S, true); render(); },
  pickBank: (d) => { S.mainBank = d.k; ui.welcome = null; Store.save(S, true); render(); },
  askBank: () => openSheet("Ta banque principale", bankList("setBank")),
  setBank: (d) => { S.mainBank = d.k; closeAll(); commit("Banque principale : " + d.k); },

  pickCat: (d, el) => {
    el.parentElement.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === el));
    const sh = el.closest(".sheet"); sh.dataset.cat = d.id;
    if (sh._quick) setTimeout(() => sh._quick(d.id), 180);
  },
  classify: () => classifySheet(),
  copyDiag: async () => {
    const txt = `${APP_NAME} ${VERSION}\n` + (ui.diag || []).join("\n\n");
    try { await navigator.clipboard.writeText(txt); toast("Diagnostic copié : colle-le dans ta conversation avec Claude"); }
    catch { openSheet("Diagnostic", `<div class="section"><div class="group" style="padding:12px"><textarea readonly style="width:100%;height:50vh;font:11px ui-monospace,monospace;background:none;color:inherit;border:0">${esc(txt)}</textarea></div></div><p class="foot">Sélectionne tout, copie, et colle-le dans ta conversation avec Claude.</p>`, { stack: true }); }
  },

  import: async () => {
    // pas de filtre : sur iPhone, un filtre trop strict grise certains fichiers (CSV Revolut…)
    const files = await pickFile("", true);
    if (!files.length) return;
    toast(files.length > 1 ? `Lecture de ${files.length} fichiers…` : "Lecture du fichier…");
    ui.diag = [];
    const found = [], errors = [], loans = [];
    for (const f of files) {
      try {
        const buf = await f.arrayBuffer();
        if (isPdf(buf)) {
          let res; try { res = await readPdf(buf, f.name); } catch (e) { if (e && e.diag) ui.diag.push(e.diag); throw e; }
          ui.diag.push(res.diag);
          if (res.loan) { loans.push(res.loan); continue; }
          for (const r of res) found.push({ file: f.name, res: r });
          continue;
        }
        const sheets = await readBankFile(buf, f.name);
        let res = [];
        try { res = analyse(sheets, f.name); } catch (e) { ui.diag.push(diagnose(sheets, f.name)); throw e; }
        ui.diag.push(diagnose(sheets, f.name, res));
        for (const r of res) found.push({ file: f.name, res: r });
      }
      catch (e) { errors.push(f.name + " : " + ((e && e.message) || String(e))); }
    }
    if (loans.length) {
      const acc = applyLoanTables(loans);
      if (!found.length && !errors.length) { ui.tab = "patrimoine"; commit(`${plural(loans.length, "tableau", "tableaux")} d’amortissement lu${loans.length > 1 ? "s" : ""}`); setTimeout(() => accountSheet(acc), 400); return; }
      toast(`${plural(loans.length, "tableau", "tableaux")} d’amortissement lu${loans.length > 1 ? "s" : ""}`);
      if (!found.length) { commit(); return; }
    }
    if (!found.length) { openSheet("Import impossible", section("", errors.map((e) => `<div class="row" style="user-select:text;-webkit-user-select:text">${esc(e)}</div>`).join(""), { foot: `Fais une capture de cet écran et envoie-la à Claude. · ${APP_NAME} ${VERSION}` }) + (ui.diag.length ? `<div class="section"><button class="btn tinted" data-a="copyDiag">Copier le diagnostic pour Claude</button></div>` : "")); return; }
    importSheet(groupFound(found), errors);
  },
  tx: (d) => txSheet(S.tx.find((t) => t.id === d.id)),
  addExpense: () => expenseSheet(),
  addPlanned: () => (topSheet() ? (closeAll(), setTimeout(() => plannedSheet(), 380)) : plannedSheet()),
  planned: (d) => plannedSheet(S.planned.find((p) => p.id === d.id)),
  catBudget: (d) => catBudgetSheet(d.id),
  catEdit: (d) => catSheet(d.id ? S.categories.find((c) => c.id === d.id) : null, d.from === "grid"),
  fixed: (d) => fixedSheet(d.k),
  addAccount: () => accountSheet(),
  newPocket: () => accountSheet(null, "especes"),
  newSaving: () => accountSheet(null, "livret", { bank: "Revolut" }),
  newLoan: () => accountSheet(null, "credit", { name: "Prêt immobilier" }),
  payIn: () => payInSheet(),
  newPortfolio: () => accountSheet(null, "invest"),
  account: (d) => accountSheet(S.accounts.find((a) => a.id === d.id)),
  setBalance: (d) => balanceSheet(S.accounts.find((a) => a.id === d.id)),
  goal: (d) => goalSheet(d.id ? S.goals.find((g) => g.id === d.id) : null),
  prime: (d) => primeSheet(d.id ? S.primes.find((p) => p.id === d.id) : null),
  simulator: () => simSheet(),
  bilan: (d) => bilanSheet(d.k),
  reimbAdd: (d) => reimbSheet(d.id ? S.reimb.find((r) => r.id === d.id) : null),
  applePay: async () => {
    const [f] = await pickFile(".txt,.csv,text/plain");
    if (!f) return;
    const items = parseApplePay(await f.text(), S.categories);
    const seen = new Set(S.applePaySeen);
    let n = 0;
    for (const it of items) {
      if (seen.has(it.key)) continue;
      M.addManual(S, { d: it.d, l: it.l, a: it.a, c: it.c, src: "applepay", acc: mainAccId() || undefined });
      S.applePaySeen.push(it.key); n++;
    }
    S.applePaySeen = S.applePaySeen.slice(-2000);
    commit(n ? plural(n, "paiement ajouté", "paiements ajoutés") : "Aucun nouveau paiement");
  },
  applePayHelp: () => applePayHelpSheet(),
  reminderHelp: () => openSheet("Notification de rappel", `<div class="section"><div class="group" style="padding:14px 16px">
    <ol class="steps"><li>Ouvre l’app <b>Raccourcis</b> → onglet <b>Automatisation</b> → <b>+</b>.</li>
    <li>Choisis <b>Heure de la journée</b>, 9:00, <b>Mensuel</b>, le <b>${S.reminderDay}</b>.</li><li>« Exécuter immédiatement ».</li>
    <li>Action <b>Afficher la notification</b> : « Importe tes relevés du mois ».</li><li>Ajoute ensuite l’action <b>Ouvrir l’URL</b> avec l’adresse de l’app, pour l’ouvrir d’un toucher.</li></ol></div></div>`),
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
      S = migrate(s); await Store.save(S, true); render(); toast("Sauvegarde restaurée");
    } catch (e) { alert(e.message); }
  },
  backups: async () => {
    const ks = await Store.backups();
    openSheet("Copies automatiques", section("", ks.length ? ks.map((k) => `<button class="row" data-a="useBackup" data-k="${k}"><div class="main">${longDate(k.slice(7), true)}</div>${chev}</button>`).join("") : `<div class="row muted">Aucune copie pour l’instant.</div>`,
      { foot: "Une copie par jour d’utilisation, les 14 dernières sont gardées." }));
  },
  useBackup: async (d) => {
    if (!confirm("Revenir à la copie du " + longDate(d.k.slice(7), true) + " ?")) return;
    S = migrate(Store.upgrade(await Store.readBackup(d.k))); await Store.save(S, true); closeAll(); render(); toast("Copie restaurée");
  },
  wipe: async () => {
    if (!confirm("Effacer toutes les données de l’app sur ce téléphone ? Pense à exporter une sauvegarde avant.")) return;
    await Store.wipe(); location.reload();
  },
};

// ------------------------------------------------------------------ feuilles détaillées
/** Nom d'un compte épargne : « Transactions du coffre Vacances (EUR) » → « Coffre Vacances ». */
function savingsName(res) {
  const t = String(res.sheet || "");
  if (t && t !== "PDF" && !/\.(csv|txt|xlsx?)$/i.test(t)) {
    const n = t.replace(/^(transactions?|opérations?)\s+(du|de la|de l’|de l'|des|sur le|sur la)\s+/i, "").replace(/\s+(du|from)\s+\d.*$/i, "").replace(/\s*\([A-Z]{3}\)\s*$/, "").trim();
    if (n) return n.charAt(0).toUpperCase() + n.slice(1);
  }
  return "Livret" + (res.bank ? " " + res.bank : "");
}
/** Plusieurs relevés du même compte (un PDF par mois…) → une seule carte à importer. */
function groupFound(found) {
  const sig = (r) => r.ident ? `${r.bank}|${r.ident}` : `${r.bank}|${r.type}|${norm(r.kind ?? r.sheet ?? "").replace(/[^A-Z]/g, "").slice(0, 30)}`;
  const g = new Map();
  for (const f of found) { const k = sig(f.res); if (!g.has(k)) g.set(k, []); g.get(k).push(f); }
  return [...g.values()].map((list) => list.length === 1 ? list[0]
    : { file: `${list.length} relevés`, files: list.length, res: { ...mergeParts(list.map((f) => f.res)), sheet: list[0].res.sheet } });
}

function importSheet(found, errors) {
  const accOpts = (sel) => S.accounts.map((a) => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${esc(a.name)}</option>`).join("") + `<option value="new" ${sel === "new" ? "selected" : ""}>Nouveau compte…</option><option value="skip" ${sel === "skip" ? "selected" : ""}>Ne pas importer</option>`;
  const items = found.map((f) => { const m = M.matchAccount(S, f.res); return { ...f, acc: m ? m.id : "new", name: f.res.name || (f.res.type === "livret" ? savingsName(f.res) : f.res.bank || f.file.replace(/\.[^.]+$/, "")), type: f.res.type }; });
  const body = `<div style="height:6px"></div>` + items.map((it, i) => {
    const ds = it.res.tx.map((t) => t.d).sort();
    return `<div class="section"><div class="section-h"><span class="cap">${esc(it.file)}</span></div><div class="group">
      <div class="row"><div class="main"><div class="t">${ds.length ? plural(it.res.tx.length, "opération") : "Aucune opération"}${it.res.balance ? ` · solde ${eur(it.res.balance.bal)}` : ""}</div><div class="s">${ds.length ? `du ${fmtDate(ds[0])} au ${fmtDate(ds[ds.length - 1])}` : "seulement le solde"}${it.res.skipped > 3 ? ` · ${it.res.skipped} lignes non lues` : ""}${it.res.bank ? " · " + esc(it.res.bank) : ""}${it.res.sheet && it.res.sheet !== "PDF" && !/\.(csv|txt)$/i.test(it.res.sheet) ? " · " + esc(it.res.sheet) : ""}</div></div>
      ${it.acc !== "new" ? icon("check", 20, 2.6, GREEN) : ""}</div>
      <div class="field"><label>Compte</label><select data-imp="${i}" data-k="acc">${accOpts(it.acc)}</select></div>
      <div class="${it.acc === "new" ? "" : "hidden"}" data-new="${i}">
        <div class="field"><label>Nom</label><input data-imp="${i}" data-k="name" value="${esc(it.name)}"></div>
        <div class="field"><label>Type</label><select data-imp="${i}" data-k="type">${["courant", "joint", "livret"].map((t) => `<option value="${t}" ${t === it.type ? "selected" : ""}>${ACCOUNT_TYPES[t].label}</option>`).join("")}</select></div>
      </div></div></div>`;
  }).join("") + (errors.length ? section("Fichiers non lus", errors.map((e) => `<div class="row s">${esc(e)}</div>`).join("")) : "")
    + (ui.diag.length ? `<div class="section"><button class="btn tinted" data-a="copyDiag">Il manque des opérations ? Copier le diagnostic pour Claude</button></div>` : "")
    + `<p class="foot" style="margin-bottom:16px">Comptes déjà vus reconnus tout seuls. Doublons ignorés. Les virements entre tes comptes ne comptent pas comme des dépenses.</p>`;
  const sh = openSheet(items.length === 1 ? "1 compte" : `${items.length} comptes`, body, {
    doneLabel: "Importer",
    done: () => {
      let added = 0, repl = 0; const before = S.reimb.filter((r) => r.done).length;
      for (const it of items) {
        if (it.acc === "skip") continue;
        let acc = S.accounts.find((a) => a.id === it.acc);
        if (!acc) acc = M.createAccount(S, { name: it.name || "Compte", type: it.type, bank: it.res.bank, ident: it.res.ident });
        if (acc.type === "livret" && acc.hidden == null && /taxe|copro|frais|imp[oô]t/i.test(acc.name)) acc.hidden = true;
        if (it.res.overdraft && acc.overdraft == null) acc.overdraft = it.res.overdraft;
        const r = M.importTx(S, acc, it.res);
        added += r.added; repl += r.replaced;
      }
      M.linkInternal(S);
      const reimbDone = S.reimb.filter((r) => r.done).length - before;
      ui.tab = isSimple() ? "stats" : "home"; ui.page = null;
      commit(`${plural(added, "opération ajoutée", "opérations ajoutées")}${repl ? ` · ${repl} saisies remplacées` : ""}${reimbDone ? ` · ${plural(reimbDone, "remboursement reçu", "remboursements reçus")}` : ""}`);
      const nb = S.accounts.filter((a) => !a.anchor && (a.type === "courant" || a.type === "joint" || a.type === "livret"));
      ui.afterImport = true;
      if (nb.length) setTimeout(() => balanceSheet(nb[0], "Le relevé n’indique pas le solde. Quel est le solde actuel de ce compte dans ton app bancaire ?"), 450);
      else setTimeout(nextAfterImport, 450);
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
      <div class="kpi ${amountCls(t.a)}" style="font-size:34px">${signedEur(t.a)}</div>
      <div style="margin-top:4px">${esc(t.l)}</div><div class="foot" style="margin:2px 0 0">${relDay(t.d)} · ${esc(accName(t.acc))}${t.src === "applepay" ? " · Apple Pay" : t.src === "main" ? " · saisie à la main" : ""}</div></div>
    <div class="section"><div class="section-h"><span class="cap">Catégorie</span></div>${catGrid(t.c)}</div>
    ${t.src === "import" ? section("", `<label class="row"><div class="main"><div class="t">Toujours classer « ${esc(kw)} » ici</div><div class="s">Pour les prochaines fois et les opérations déjà là</div></div>
      <span class="switch"><input type="checkbox" name="rule" checked><i></i></span></label>`) : ""}
    ${section("", `<div class="field"><label>Étiquettes</label><input name="tags" placeholder="#vacances #cadeau" value="${esc((t.tags || []).map((g) => "#" + g).join(" "))}" autocapitalize="off"></div>`, { foot: "Pour suivre un voyage ou un projet, toutes catégories confondues." })}
    ${t.a < 0 ? `<div class="section"><button class="btn tinted" data-a="reimbFromTx" data-id="${t.id}">${icon("back", 20)} J’attends un remboursement</button></div>` : ""}
    <div class="section"><button class="btn danger" data-a="delTx" data-id="${t.id}">Supprimer l’opération</button></div>`, {
    done: () => {
      const c = sh.dataset.cat;
      t.tags = parseTags(sheetVal("tags", sh));
      let n = 0;
      if (c && c !== t.c) {
        M.setCategory(S, t, c);
        const r = sh.querySelector('[name="rule"]');
        n = r && r.checked ? M.addRule(S, kw, c) : 0;
      }
      commit(n ? `Classée, et ${plural(n, "autre opération", "autres opérations")} aussi` : "Enregistré");
    },
  });
  sh.dataset.cat = t.c;
}
A.delTx = (d) => {
  const t = S.tx.find((x) => x.id === d.id);
  if (t.src === "import" && !confirm("Supprimer cette opération ? Elle reviendra si tu réimportes le même relevé.")) return;
  S.tx = S.tx.filter((x) => x.id !== d.id); closeAll(); commit("Opération supprimée");
};
A.reimbFromTx = (d) => { const t = S.tx.find((x) => x.id === d.id); reimbSheet(null, { l: prettyLabel(t.l), a: -t.a, d: t.d, c: t.c }, true); };

/** Compte courant de la banque principale (s'il existe). */
function mainAccId() {
  const nb = norm(S.mainBank || "").replace(/[’']/g, " ");
  const a = nb && S.accounts.find((x) => x.type === "courant" && norm((x.bank || "") + " " + x.name).replace(/[’']/g, " ").includes(nb));
  return a ? a.id : "";
}
function expenseSheet() {
  const accs = S.accounts.filter((a) => a.type === "courant" || a.type === "joint");
  const sh = openSheet("Nouvelle dépense", scanBlock() + amountField() + section("", `<div class="field"><label>Libellé</label><input name="l" placeholder="Ex. Boulangerie" autocapitalize="sentences"></div>
    <div class="field"><label>Date</label><input name="d" type="date" value="${todayStr()}"></div>
    ${accs.length > 1 ? `<div class="field"><label>Compte</label><select name="acc">${accs.map((a) => `<option value="${a.id}" ${a.id === mainAccId() ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></div>` : ""}
    <div class="field"><label>Étiquettes</label><input name="tags" placeholder="facultatif" autocapitalize="off"></div>`)
    + `<div class="section"><div class="section-h"><span class="cap">Catégorie</span></div>${catGrid("", spendCats)}</div>`, {
    doneLabel: "Ajouter",
    done: () => {
      const a = parseAmount(sheetVal("a", sh));
      if (!a) { toast("Indique un montant"); return false; }
      const c = sh.dataset.cat || "";
      const t = M.addManual(S, { d: sheetVal("d", sh) || todayStr(), l: sheetVal("l", sh) || cat(c || "autre").name, a, c, acc: sheetVal("acc", sh) || undefined });
      if (t) t.tags = parseTags(sheetVal("tags", sh));
      commit("Dépense ajoutée");
    },
  });
  wireScan(sh, { l: "l", d: "d", onCat: (c) => { const b = sh.querySelector(`.cats [data-id="${c}"]`); if (b) b.click(); } });
}

// ------------------------------------------------------------------ ticket de caisse / facture en photo → montant + magasin
const scanBlock = () => `<div class="section" style="margin-bottom:12px"><button type="button" class="btn tinted scan">${icon("camera", 20)} <span>Lire un ticket ou une facture</span></button></div>`;
/** Branche le bouton « Lire un ticket » d'une feuille : remplit le montant, le libellé (ou le demande), la date et la catégorie. */
function wireScan(sh, { l, d = "", onCat = null }) {
  const btn = sh.querySelector(".scan"); if (!btn) return;
  const lbl = btn.querySelector("span");
  btn.addEventListener("click", async () => {
    const [f] = await pickFile("image/*,application/pdf"); if (!f) return;
    btn.disabled = true; lbl.textContent = "Lecture du ticket…";
    try {
      const { readTicket } = await import("./ticket.js");
      const r = await readTicket(f, (p) => { lbl.textContent = `Lecture du ticket… ${Math.round(p * 100)} %`; });
      const fa = sh.querySelector('[name="a"]'), fl = sh.querySelector(`[name="${l}"]`), fd = d && sh.querySelector(`[name="${d}"]`);
      if (r.total) fa.value = r.total.toFixed(2).replace(".", ",");
      if (fd && r.date) fd.value = r.date;
      if (r.sure) { fl.value = r.merchant; if (onCat && r.cat) onCat(r.cat); }
      if (!r.total) toast("Je n’ai pas trouvé le montant : tape-le");
      if (!r.sure) askLabel(fl, r.guess, !!r.total);
      else if (r.total) toast("Ticket lu : vérifie puis Ajouter");
    } catch (e) { toast((e && e.message) || "Le ticket n’a pas pu être lu"); }
    finally { btn.disabled = false; lbl.textContent = "Lire un autre ticket"; }
  });
}
/** Le magasin n'a pas été trouvé sur le ticket : on demande le libellé. */
function askLabel(field, guess, found) {
  const sh = openSheet("Quel magasin ?", section("", `<div class="field"><label>Libellé</label><input name="ask" value="${esc(guess || "")}" placeholder="Ex. Boulangerie" autocapitalize="sentences"></div>`,
    { foot: `${found ? "J’ai trouvé le montant, mais pas" : "Je n’ai pas trouvé"} le nom du magasin sur le ticket.${guess ? " C’est peut-être celui-ci : corrige-le si besoin." : ""}` }), {
    stack: true, doneLabel: "OK",
    done: () => { const v = sheetVal("ask", sh); if (!v) { toast("Indique un libellé"); return false; } field.value = v; },
  });
  const i = sh.querySelector('[name="ask"]'); setTimeout(() => { i.focus(); i.select(); }, 350);
}

// ------------------------------------------------------------------ à venir : charges fixes + dépenses prévues, toutes modifiables
function upcoming(f) {
  return [...f.fixed.map((x) => ({ d: x.d, l: x.name, a: x.a, c: x.c, kind: x.custom ? "mois" : "fixe", key: x.key })),
    ...f.planned.map((x) => ({ d: x.d, l: x.l, a: x.a > 0 ? x.a : -Math.abs(x.a), c: x.c, kind: "prévue", id: x.id }))].sort((a, b) => (a.d < b.d ? -1 : 1));
}
function upRow(x) {
  const late = x.d < todayStr();
  const act = x.id ? `data-a="planned" data-id="${x.id}"` : `data-a="fixed" data-k="${esc(x.key)}"`;
  return `<div class="mini" ${act} role="button" tabindex="0" style="cursor:pointer">${ic(cat(x.c || "autre"), "sm")}<span class="n">${esc(x.l)} <span class="${late ? "warn" : ""}">· ${late ? "pas encore vue" : shortDay(x.d)}</span></span><span class="a ${amountCls(x.a)}">${signedEur(x.a)}</span></div>`;
}
A.allUpcoming = () => {
  const up = upcoming(M.forecast(S));
  openSheet("À venir avant la paie", `<div class="section"><div class="group" style="padding:6px 16px">${up.map(upRow).join("")}</div></div>
    <div class="section"><button class="btn tinted" data-a="addPlanned">Ajouter (une fois ou tous les mois)</button></div>`, { stack: true });
};

function plannedSheet(p = null) {
  const sh = openSheet(p ? (p.a > 0 ? "Rentrée prévue" : "Dépense prévue") : "À venir", amountField(p ? Math.abs(p.a).toFixed(2).replace(".", ",") : "") +
    section("", `<div class="field"><label>Libellé</label><input name="l" placeholder="Ex. Garage" value="${esc(p ? p.l : "")}"></div>
    <div class="field"><label>Date</label><input name="d" type="date" value="${p ? p.d : addDays(todayStr(), 7)}"></div>
    ${p ? "" : `<label class="row"><div class="main"><div class="t">Tous les mois</div><div class="s">Revient chaque mois à cette date</div></div><span class="switch"><input type="checkbox" name="monthly"><i></i></span></label>`}
    <label class="row"><div class="main"><div class="t">C’est une rentrée d’argent</div></div><span class="switch"><input type="checkbox" name="pos" ${p && p.a > 0 ? "checked" : ""}><i></i></span></label>`,
    { foot: "Comptée dans « Reste jusqu’à la paie ». Quand la vraie dépense arrive (Apple Pay ou relevé), elle la remplace." })
    + `<div class="section"><div class="section-h"><span class="cap">Catégorie</span></div>${catGrid(p ? p.c : "", spendCats)}</div>`
    + (p ? `<div class="section"><button class="btn danger" data-a="delPlanned" data-id="${p.id}">Supprimer</button></div>` : ""), {
    doneLabel: p ? "OK" : "Ajouter",
    done: () => {
      const a = parseAmount(sheetVal("a", sh));
      if (!a) { toast("Indique un montant"); return false; }
      const c = sh.dataset.cat || "autre";
      const pos = sh.querySelector('[name="pos"]').checked, mon = sh.querySelector('[name="monthly"]');
      if (mon && mon.checked) {
        const d = sheetVal("d", sh) || todayStr();
        S.fixed.custom = [...(S.fixed.custom || []), { id: uid(), name: sheetVal("l", sh) || cat(c).name, amount: Math.abs(a), pos, day: +d.slice(8, 10), c }];
        commit("Ajouté : tous les mois"); return;
      }
      const item = { id: p ? p.id : uid(), d: sheetVal("d", sh) || todayStr(), l: sheetVal("l", sh) || cat(c).name, a: pos ? Math.abs(a) : -Math.abs(a), c };
      S.planned = S.planned.filter((x) => x.id !== item.id).concat(item);
      commit(p ? "Modifié" : "Ajouté");
    },
  });
  if (p) sh.dataset.cat = p.c || "";
}
A.delPlanned = (d) => { S.planned = S.planned.filter((x) => x.id !== d.id); closeAll(); commit("Supprimée"); };

function catSheet(c = null, fromGrid = false) {
  const isNew = !c;
  const st = { color: c ? c.color : CAT_COLORS[S.categories.length % CAT_COLORS.length], icon: c ? c.icon || "dots" : "gift" };
  const preview = () => `<span class="ic" style="--c:${st.color};width:72px;height:72px;border-radius:22px">${icon(st.icon, 36, 2)}</span>`;
  const sh = openSheet(isNew ? "Nouvelle catégorie" : c.name, `<div style="display:flex;justify-content:center;margin:6px 0 16px" class="catprev">${preview()}</div>
    ${section("", `<div class="field"><label>Nom</label><input name="name" value="${esc(c ? c.name : "")}" placeholder="Ex. Cadeaux" autocapitalize="sentences"></div>
      <div class="field"><label>Budget</label><input name="budget" inputmode="decimal" value="${c && c.budget ? c.budget : ""}" placeholder="aucun"><span class="muted">€ / mois</span></div>`)}
    <div class="section"><div class="section-h"><span class="cap">Couleur</span></div><div class="group swatches">${CAT_COLORS.map((col) => `<button data-a="pickColor" data-k="${col}" style="--c:${col};background:${col}" class="${col === st.color ? "on" : ""}" aria-label="Couleur ${col}"></button>`).join("")}</div></div>
    <div class="section"><div class="section-h"><span class="cap">Icône</span></div><div class="icongrid" style="--c:${st.color}">${CAT_ICONS.map((n) => `<button data-a="pickIcon" data-k="${n}" class="${n === st.icon ? "on" : ""}" aria-label="Icône ${n}">${icon(n, 21, 2)}</button>`).join("")}</div></div>
    ${!isNew && !defaultCategories().some((d) => d.id === c.id) ? `<div class="section"><button class="btn danger" data-a="delCat" data-id="${c.id}">Supprimer la catégorie</button></div>` : ""}`, {
    stack: fromGrid, doneLabel: isNew ? "Créer" : "OK",
    done: () => {
      const name = sheetVal("name", sh);
      if (!name) { toast("Donne un nom à la catégorie"); return false; }
      const target = c || { id: "c" + uid() };
      Object.assign(target, { name, color: st.color, icon: st.icon, budget: Math.abs(num(sheetVal("budget", sh))) });
      if (isNew) S.categories.splice(Math.max(0, S.categories.findIndex((x) => x.id === "versjoint")), 0, target);
      if (fromGrid) {
        // met à jour la grille de la feuille d'en dessous et y sélectionne la nouvelle catégorie
        const under = [...document.querySelectorAll(".sheet")].filter((x) => x !== sh).pop();
        const grid = under && under.querySelector(".cats");
        if (grid) { grid.outerHTML = catGrid(target.id, grid.dataset.only ? spendCats : null); under.dataset.cat = target.id; }
        if (under && under._quick) setTimeout(() => under._quick(target.id), 450);
        Store.save(S); toast("Catégorie créée");
      } else commit(isNew ? "Catégorie créée" : "Enregistré");
    },
  });
  sh._st = st; sh._preview = preview;
}
A.pickColor = (d, el) => { const sh = el.closest(".sheet"); sh._st.color = d.k; sh.querySelectorAll(".swatches button").forEach((b) => b.classList.toggle("on", b === el)); sh.querySelector(".icongrid").style.setProperty("--c", d.k); sh.querySelector(".catprev").innerHTML = sh._preview(); };
A.pickIcon = (d, el) => { const sh = el.closest(".sheet"); sh._st.icon = d.k; sh.querySelectorAll(".icongrid button").forEach((b) => b.classList.toggle("on", b === el)); const p = sh.querySelector(".catprev"); if (p) p.innerHTML = sh._preview(); };
A.delCat = (d) => {
  const n = S.tx.filter((t) => t.c === d.id).length;
  if (!confirm(`Supprimer cette catégorie ?${n ? ` Ses ${n} opérations passeront en « Non classé ».` : ""}`)) return;
  S.tx.forEach((t) => { if (t.c === d.id) t.c = "autre"; });
  S.rules = S.rules.filter((r) => r.cat !== d.id);
  S.categories = S.categories.filter((c) => c.id !== d.id); closeAll(); commit("Catégorie supprimée");
};

function catBudgetSheet(id) {
  const c = cat(id);
  const p = M.months(S)[ui.pIdx];
  const ops = M.periodOps(S, p).filter((t) => t.c === id).sort((a, b) => (a.d < b.d ? 1 : -1));
  const sh = openSheet(c.name, section("Budget par mois", `<div class="field"><label>Montant</label><input name="b" type="text" inputmode="decimal" placeholder="aucun" value="${c.budget || ""}"><span class="muted">€</span></div>`)
    + `<div class="section"><button class="btn tinted" data-a="catEdit" data-id="${id}">Icône, couleur et nom</button></div>`
    + (ops.length ? section("Opérations du mois", ops.map(txRow).join("")) : ""), {
    done: () => { const cc = S.categories.find((x) => x.id === id); cc.budget = Math.abs(num(sheetVal("b", sh))); commit(); },
  });
}

function fixedSheet(key) {
  const f = M.recurring(S).find((r) => r.key === key);
  if (!f) return;
  const monthly = f.rhythm === "chaque mois";
  const sh = openSheet(f.name, amountField(f.amount.toFixed(2).replace(".", ",")) + section("", `<div class="field"><label>Nom</label><input name="l" value="${esc(f.name)}"></div>
    ${monthly ? `<div class="field"><label>Jour du mois</label><input name="day" type="number" inputmode="numeric" min="1" max="31" value="${f.day || +f.next.slice(8, 10)}"></div>` : `<div class="row"><div class="main">Rythme</div><div class="v muted">${f.rhythm}</div></div>`}
    <div class="row"><div class="main">Prochaine fois</div><div class="v muted">${relDay(f.next)}</div></div>`,
    { foot: f.custom ? "Ajoutée par toi, revient chaque mois." : "Repérée toute seule dans tes relevés. Tes changements sont gardés." })
    + `<div class="section"><div class="section-h"><span class="cap">Catégorie</span></div>${catGrid(f.c || "autre")}</div>`
    + `<div class="section"><button class="btn danger" data-a="ignoreFixed" data-k="${esc(key)}">${f.custom ? "Supprimer" : "Ce n’est pas une charge fixe"}</button></div>`, {
    stack: !!topSheet(),
    done: () => {
      const a = parseAmount(sheetVal("a", sh));
      if (!a) { toast("Indique un montant"); return false; }
      const name = sheetVal("l", sh) || f.name, day = Math.min(31, Math.max(1, +sheetVal("day", sh) || 0)) || null, c = sh.dataset.cat || f.c;
      if (f.custom) {
        const x = S.fixed.custom.find((y) => "custom:" + y.id === key);
        Object.assign(x, { name, amount: Math.abs(a), c, ...(day ? { day } : {}) });
      } else {
        S.fixed.edit = { ...(S.fixed.edit || {}), [key]: { name, amount: Math.abs(a), c, ...(day ? { day } : {}) } };
      }
      closeAll(); commit("Modifié");
    },
  });
  sh.dataset.cat = f.c || "";
}
A.ignoreFixed = (d) => {
  if (d.k.startsWith("custom:")) S.fixed.custom = (S.fixed.custom || []).filter((y) => "custom:" + y.id !== d.k);
  else S.fixed.ignore.push(d.k);
  closeAll(); commit("Retiré");
};

function balanceSheet(acc, msg = "") {
  const cur = acc.anchor ? M.balanceAt(S, acc) : null;
  const sh = openSheet("Solde de " + acc.name, amountField(cur != null ? String(cur).replace(".", ",") : "") + section("", `<div class="field"><label>À la date du</label><input name="d" type="date" value="${todayStr()}"></div>`,
    { foot: msg || "Le solde affiché dans ton app bancaire. L’app le met ensuite à jour avec les opérations." }), {
    done: () => {
      const v = parseAmount(sheetVal("a", sh));
      if (isNaN(v)) { toast("Indique un montant"); return false; }
      acc.anchor = { date: sheetVal("d", sh) || todayStr(), bal: v, src: "saisi", at: Date.now() };
      commit("Solde enregistré");
      if (ui.afterImport) setTimeout(nextAfterImport, 450);
    },
  });
}

function accountSheet(acc = null, newType = "livret", pre = {}) {
  const isNew = !acc;
  const a = acc || { name: "", type: newType, bank: "", ...pre };
  const types = Object.entries(ACCOUNT_TYPES).filter(([k]) => k === a.type || k !== "invest" || S.features.invest || newType === "invest");
  let body = section("", `<div class="field"><label>Nom</label><input name="name" value="${esc(a.name)}" placeholder="${a.type === "especes" ? "Ex. Enveloppe vacances" : a.type === "invest" ? "Ex. PEA, Revolut actions" : a.bank === "Revolut" ? "Ex. Pocket Vacances" : "Ex. Livret A"}"></div>
    <div class="field"><label>Type</label><select name="type">${types.map(([k, t]) => `<option value="${k}" ${k === a.type ? "selected" : ""}>${t.label}</option>`).join("")}</select></div>
    ${a.type === "especes" ? "" : `<div class="field"><label>Banque</label><input name="bank" value="${esc(a.bank || "")}" placeholder="facultatif"></div>`}
    ${a.type === "courant" || a.type === "joint" ? `<div class="field"><label>Découvert autorisé</label><input name="overdraft" inputmode="decimal" value="${a.overdraft || ""}" placeholder="0"><span class="muted">€</span></div>` : ""}
    ${!["courant", "joint", "credit"].includes(a.type) ? `<label class="row"><div class="main"><div class="t">Argent bloqué</div><div class="s">Assurance vie, PEL, PEE, parts sociales… pas retirable tout de suite</div></div><span class="switch"><input type="checkbox" name="locked" ${M.isLocked(a) ? "checked" : ""}><i></i></span></label>` : ""}
    ${!isNew && !["courant", "joint", "credit"].includes(a.type) ? `<label class="row"><div class="main"><div class="t">Compter dans mes économies</div></div><span class="switch"><input type="checkbox" name="inpat" ${a.hidden ? "" : "checked"}><i></i></span></label>` : ""}
    ${a.type === "livret" ? `<div class="field"><label>Versé chaque mois</label><input name="autoAmt" inputmode="decimal" value="${(a.auto && a.auto.amount) || ""}" placeholder="ex. 30"><span class="muted">€</span></div>
      <div class="field"><label>Le</label><input name="autoDay" inputmode="numeric" value="${(a.auto && a.auto.day) || ""}" placeholder="1"><span class="muted">du mois</span></div>` : ""}
    ${a.type === "livret" ? `<div class="field"><label>Plafond</label><input name="cap" inputmode="decimal" value="${a.cap || ""}" placeholder="ex. 22 950"><span class="muted">€</span></div>` : ""}`);
  if (!isNew && a.type === "especes") {
    const b = M.balanceAt(S, a) || 0, log = (a.cashLog || []).slice(-8).reverse();
    body += `<div class="sum" style="margin:4px 8px 10px"><div class="lbl">Tu as de côté</div><div class="big">${eur(b)}</div></div>
      <div class="section" style="display:flex;gap:10px"><button class="btn tinted" style="flex:1" data-a="cashMove" data-id="${a.id}" data-k="1">${icon("plus", 18, 2.4)} Ajouter</button>
      <button class="btn tinted" style="flex:1" data-a="cashMove" data-id="${a.id}" data-k="-1">Retirer</button></div>`;
    if (log.length) body += section("Derniers mouvements", log.map((m) => `<div class="row"><div class="main"><div class="t">${m.a > 0 ? "Ajouté" : "Retiré"}</div><div class="s">${fmtDate(m.d)}</div></div><div class="v num ${m.a > 0 ? "pos" : ""}">${signedEur(m.a)}</div></div>`).join(""));
  } else if (!isNew && a.type === "invest") {
    const ps = S.positions.filter((p) => p.acc === a.id);
    body += section("Lignes", ps.map((p) => {
      const v = (p.qty || 0) * (p.price || 0), pv = p.pru && p.price ? v - p.qty * p.pru : null;
      return `<button class="row" data-a="position" data-id="${p.id}"><div class="main"><div class="t">${esc(p.name)}</div><div class="s">${p.qty} × ${p.price ? fmtCur(p.priceN ?? p.price, p.cur) : "cours ?"}${p.symbol ? " · " + esc(p.symbol) + (p.exch ? " " + esc(p.exch) : "") : " · cours à la main"}${p.priceDate ? " · " + (p.priceDate === todayStr() && p.priceAt ? new Date(p.priceAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : fmtDate(p.priceDate)) : ""}</div>${p.qErr && p.symbol ? `<div class="s warn">${esc(p.qErr)}</div>` : ""}</div>
        <div class="v">${p.price ? eur0(v) : `<span class="warn">à indiquer</span>`}${pv != null ? `<div class="s ${pv >= 0 ? "pos" : "bad"}">${signedEur(pv, 0)}</div>` : ""}</div>${chev}</button>`;
    }).join("") + `<button class="row" data-a="position" data-acc="${a.id}"><div class="main" style="color:var(--accent)">Ajouter une action ou un fonds</div></button>`
      + (ps.some((p) => p.symbol) ? `<button class="row" data-a="quotesNow" data-id="${a.id}"><div class="main" style="color:var(--accent)">Mettre à jour les cours</div></button>` : ""),
      { foot: S.priceApi.key ? "Les cours se mettent à jour tout seuls quand tu ouvres l’app (au plus toutes les 15 min). Offre gratuite : certaines bourses ont un peu de retard. Une action sans symbole (ex. non cotée) : cours à mettre à la main." : "Pour des cours automatiques, colle ta clé Twelve Data (gratuite) dans Réglages → Cours de bourse." });
  } else if (a.type === "credit") {
    const L = a.loan || {};
    const ls0 = M.loanStatus(L);
    if (ls0) body += loanCard(a, false);
    // un ou plusieurs prêts (ex. prêt principal + prêt à taux réduit) : additionnés
    const parts = L.parts && L.parts.length ? L.parts : [{ name: "", amount: L.amount, rate: L.rate, months: L.months, start: L.start }];
    body += parts.map((p, i) => section(parts.length > 1 ? `Prêt ${i + 1}` : "Le prêt", `${parts.length > 1 ? `<div class="field"><label>Nom</label><input name="pname${i}" value="${esc(p.name || "")}" placeholder="Ex. Prêt à taux zéro"></div>` : ""}
      <div class="field"><label>Emprunté</label><input name="pamount${i}" inputmode="decimal" value="${p.amount || ""}" placeholder="200 000"><span class="muted">€</span></div>
      <div class="field"><label>Taux</label><input name="prate${i}" inputmode="decimal" value="${p.rate ?? ""}" placeholder="3,5"><span class="muted">%</span></div>
      <div class="field"><label>Durée</label><input name="pyears${i}" inputmode="decimal" value="${p.months ? Math.round((p.months / 12) * 100) / 100 : ""}" placeholder="25"><span class="muted">ans</span></div>
      <div class="field"><label>1re échéance</label><input name="pstart${i}" type="date" value="${p.start || ""}"></div>
      ${p.crd ? "" : `<div class="field"><label>Mensualité</label><input name="ppay${i}" inputmode="decimal" value="${p.payFixed || ""}" placeholder="calculée"><span class="muted">€</span></div>`}
      ${parts.length > 1 ? `<button class="row" data-a="loanDelPart" data-id="${a.id}" data-k="${i}"><div class="main" style="color:var(--red, #D34232)">Retirer ce prêt</div></button>` : ""}`,
      { foot: p.crd ? "Lu dans le tableau d’amortissement : le restant dû suit exactement celui de la banque." : "" })).join("");
    if (!isNew) body += `<div class="section"><button class="btn tinted" data-a="loanAddPart" data-id="${a.id}">${icon("plus", 20)} Ajouter un autre prêt</button>
      <button class="btn tinted" style="margin-top:10px" data-a="loanPdf" data-id="${a.id}">${icon("down", 20)} Importer les tableaux d’amortissement (PDF)</button>
      <p class="foot" style="text-align:center">Plusieurs prêts pour la même maison ? Mets-les chacun à part : l’app additionne les mensualités et le restant dû.</p></div>`;
  } else if (!isNew) {
    const b = M.balanceAt(S, a);
    body += section("", `<button class="row" data-a="setBalance" data-id="${a.id}"><div class="main"><div class="t">Solde</div><div class="s">${a.anchor ? "indiqué au " + fmtDate(a.anchor.date) + (a.anchor.src ? " (" + a.anchor.src + ")" : "") : a.auto ? "depuis le " + fmtDate(a.auto.from) : "inconnu"}${a.auto ? ` · +${eur0(a.auto.amount)} le ${a.auto.day} de chaque mois` : ""}</div></div>
      <div class="v">${b == null ? "à indiquer" : eur(b)}${b != null && a.overdraft ? `<div class="s">${eur0(b + Number(a.overdraft))} dispo</div>` : ""}</div>${chev}</button>`, { foot: a.type === "courant" || a.type === "joint" ? "Avec un découvert autorisé, ton « zéro » devient −découvert : le reste jusqu’à la paie en tient compte." : "" });
  }
  if (!isNew) body += `<div class="section"><button class="btn danger" data-a="delAccount" data-id="${a.id}">Supprimer ce compte</button></div>`;
  const sh = openSheet(isNew ? (a.type === "especes" ? "Nouvelle poche" : a.type === "invest" ? "Nouveau portefeuille" : "Nouveau compte") : a.name, body, {
    doneLabel: isNew ? "Ajouter" : "OK",
    done: () => {
      const name = sheetVal("name", sh);
      if (!name) { toast("Donne un nom au compte"); return false; }
      const target = acc || M.createAccount(S, { name, type: sheetVal("type", sh) });
      target.name = name; target.type = sheetVal("type", sh); target.bank = sheetVal("bank", sh);
      const cap = parseAmount(sheetVal("cap", sh)); if (!isNaN(cap)) target.cap = cap;
      if (sh.querySelector('[name="autoAmt"]')) {
        const amt = parseAmount(sheetVal("autoAmt", sh)), day = Math.min(28, Math.max(1, Math.round(num(sheetVal("autoDay", sh))) || 1));
        if (isNaN(amt) || amt <= 0) delete target.auto;
        else if (!target.auto || target.auto.amount !== amt || target.auto.day !== day) {
          // on fige le solde d'aujourd'hui (versements passés compris) puis le nouveau montant compte à partir de demain
          if (target.auto && target.anchor) { const b0 = M.balanceAt(S, target); target.anchor = { ...target.anchor, bal: b0, date: todayStr() }; }
          target.auto = { amount: amt, day, from: todayStr() };
        }
      }
      const ip = sh.querySelector('[name="inpat"]'); if (ip) target.hidden = !ip.checked;
      const lk = sh.querySelector('[name="locked"]'); if (lk) target.locked = lk.checked;
      if (sh.querySelector('[name="overdraft"]')) { const od = parseAmount(sheetVal("overdraft", sh)); target.overdraft = isNaN(od) ? 0 : Math.abs(od); }
      if (target.type === "credit" && sh.querySelector('[name="pamount0"]')) { readLoanForm(target, sh); syncLoanCharge(target); }
      commit(isNew ? "Compte ajouté" : "Enregistré");
      if (isNew && target.type === "invest") setTimeout(() => accountSheet(target), 450);
      else if (isNew && target.type === "credit") { /* tout est déjà rempli */ }
      else if (isNew) setTimeout(() => balanceSheet(target, target.type === "especes" ? "Combien as-tu en espèces de côté aujourd’hui ? Ensuite, « Ajouter » ou « Retirer » dans ce compte." : ""), 450);
    },
  });
}
/** Tableaux d'amortissement lus dans des PDF → le prêt immo (une partie par tableau) + la charge fixe du mois. */
function applyLoanTables(loans, acc = null) {
  acc = acc || S.accounts.find((a) => a.type === "credit" && !a.closed) || M.createAccount(S, { name: "Prêt immobilier", type: "credit" });
  const old = (acc.loan && acc.loan.parts) || [];
  const parts = loans.map((L) => {
    const prev = old.find((p) => p.name === L.name && p.amount === L.amount);
    // 1re échéance : la 1re fois que la mensualité exacte apparaît dans les relevés, sinon le mois prochain
    const hit = S.tx.filter((t) => Math.abs(t.a + L.payment) < 0.005).map((t) => t.d).sort()[0];
    const d = String(L.day || 5).padStart(2, "0");
    const start = (prev && prev.start) || (hit ? hit.slice(0, 8) + d : shiftMonth(todayStr().slice(0, 7), todayStr().slice(8) >= d ? 1 : 0) + "-" + d);
    return { name: L.name ? L.name.toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase()) : "Prêt", amount: L.amount, rate: L.rate, months: L.months, payment: L.payment, start,
      crd: L.rows.map((r) => r.crd), total: Math.round(L.rows.reduce((x, r) => x + r.pay, 0) * 100) / 100 };
  });
  acc.loan = { parts: [...old.filter((p) => !parts.some((q) => q.name === p.name)), ...parts] };
  syncLoanCharge(acc);
  return acc;
}
/** Lit la fiche du prêt (un bloc par prêt) : un seul prêt simple, ou plusieurs prêts additionnés. */
function readLoanForm(acc, sh) {
  const old = (acc.loan && acc.loan.parts) || [];
  const parts = [];
  for (let i = 0; sh.querySelector(`[name="pamount${i}"]`); i++) {
    const amount = num(sheetVal("pamount" + i, sh)), rate = num(sheetVal("prate" + i, sh)), months = Math.round(num(sheetVal("pyears" + i, sh)) * 12);
    const start = sheetVal("pstart" + i, sh), name = sh.querySelector(`[name="pname${i}"]`) ? sheetVal("pname" + i, sh) : "";
    const payFixed = sh.querySelector(`[name="ppay${i}"]`) ? num(sheetVal("ppay" + i, sh)) || 0 : 0;
    const o = old[i] || {};
    if (!amount) continue;
    // tableau de la banque gardé tant que le prêt n'a pas changé ; sinon restant dû calculé
    if (o.crd && o.amount === amount && o.rate === rate && o.months === months) parts.push({ ...o, name: name || o.name, start });
    else parts.push(M.loanPart({ name: name || `Prêt ${i + 1}`, amount, rate, months, start, payFixed }));
  }
  if (parts.length === 1 && !parts[0].crd && !parts[0].payFixed && !(old[0] && old[0].crd)) { const p = parts[0]; acc.loan = { amount: p.amount, rate: p.rate, months: p.months, start: p.start }; }
  else acc.loan = { parts };
}
A.loanAddPart = (d) => {
  const acc = S.accounts.find((a) => a.id === d.id), sh = topSheet();
  if (sh && sh.querySelector('[name="pamount0"]')) readLoanForm(acc, sh);
  const L = acc.loan || {};
  const parts = L.parts ? L.parts : L.amount ? [M.loanPart({ name: "Prêt 1", ...L })] : [];
  acc.loan = { parts: [...parts, { name: "", amount: 0, rate: 0, months: 0, start: "" }] };
  closeAll(); Store.save(S); setTimeout(() => accountSheet(acc), 380);
};
A.loanDelPart = (d) => {
  const acc = S.accounts.find((a) => a.id === d.id);
  if (acc.loan && acc.loan.parts) acc.loan.parts.splice(+d.k, 1);
  syncLoanCharge(acc); closeAll(); commit("Prêt retiré"); setTimeout(() => accountSheet(acc), 380);
};
/** La charge fixe « Prêt immo » suit la mensualité du prêt (et remplace les lignes « échéance prêt » trouvées dans les relevés). */
function syncLoanCharge(acc) {
  const ls = acc.loan && M.loanStatus(acc.loan);
  if (!ls) return;
  const sp = M.simpleState(S);
  const isLoan = (c) => c.loan === acc.id || (/PRET|CREDIT IMMO|EMPRUNT|ECHEANCE/.test(norm(c.name)) && !/ASSURANCE/.test(norm(c.name)));
  const keep = sp.charges.find(isLoan);
  sp.charges = sp.charges.filter((c) => !isLoan(c) || c === keep);
  const c = keep || (sp.charges.push({ id: uid(), name: "", amount: 0 }), sp.charges[sp.charges.length - 1]);
  Object.assign(c, { name: "Prêt immo", amount: ls.payment, loan: acc.id }); delete c.per;
}
A.loanPdf = async (d) => {
  const acc = S.accounts.find((a) => a.id === d.id);
  const files = await pickFile(".pdf,application/pdf", true);
  if (!files.length) return;
  const loans = [];
  for (const f of files) {
    try { const r = await readPdf(await f.arrayBuffer(), f.name); if (r.loan) loans.push(r.loan); else toast(f.name + " n’est pas un tableau d’amortissement"); }
    catch (e) { toast(e.message); }
  }
  if (!loans.length) return;
  if (acc.loan && acc.loan.parts && d.k !== "add") acc.loan.parts = [];
  applyLoanTables(loans, acc);
  closeAll(); commit(`${plural(loans.length, "prêt")} lu${loans.length > 1 ? "s" : ""}`);
  setTimeout(() => accountSheet(acc), 400);
};
/** Prêt immo : où j'en suis. */
function loanCard(a, click = true) {
  const ls = a.loan && M.loanStatus(a.loan);
  const yl = Math.floor(ls ? ls.left / 12 : 0), ml = ls ? ls.left % 12 : 0;
  const inner = ls ? `${kpi(eur0(ls.crd), "à rembourser")}${bar(ls.pct, "#5569A0")}
    <div class="s" style="margin-top:6px;display:flex;justify-content:space-between"><span>${eur0(ls.payment)} par mois</span><span>fini en ${monthLabel(ls.end).toLowerCase()}</span></div>
    <div class="s" style="margin-top:2px">Encore ${yl ? plural(yl, "an") : ""}${yl && ml ? " et " : ""}${ml ? ml + " mois" : ""}</div>
    ${ls.parts && ls.parts.length > 1 ? `<div style="margin-top:8px;border-top:.5px solid var(--sep);padding-top:6px">${ls.parts.map((p) => `<div class="mini" style="font-size:13px;padding:3px 0"><span class="n">${esc(p.name)} <span>· ${eur(p.payment)}/mois</span></span><span class="a num">${eur0(p.crd)}</span></div>`).join("")}</div>` : ""}`
    : `<div class="s">Indique le montant emprunté, le taux, la durée et la 1re échéance.</div>`;
  return hcard("#5569A0", "key", a.name, "", inner, click ? `data-a="account" data-id="${a.id}"` : "");
}
function payInSheet() {
  const pc = M.payCountdown(S), sal = M.salaryInfo(S);
  const v = pc.set ? pc.got : sal.amount || "";
  const sh = openSheet("Ma paie", amountField(v ? String(v).replace(".", ",") : "") + section("", `<div class="row"><div class="main">Depuis le</div><div class="v muted">${longDate(pc.period.start)}</div></div>`,
    { foot: "Tout ce qui sort de tes comptes (dépenses, et ce que tu mets de côté) se retire tout seul. Tu peux ajouter une prime ou un extra en changeant le montant." })
    + (pc.set ? `<div class="section"><button class="btn danger" data-a="payInDel">Effacer</button></div>` : ""), {
    doneLabel: "OK",
    done: () => {
      const a = parseAmount(sheetVal("a", sh));
      if (!a) { toast("Indique un montant"); return false; }
      S.payIn = { ...(S.payIn || {}), [pc.key]: Math.abs(a) };
      commit("Paie enregistrée");
    },
  });
}
A.payInDel = () => { const k = M.payCountdown(S).key; if (S.payIn) delete S.payIn[k]; closeAll(); commit("Effacé"); };

/** Espèces : ajouter ou retirer de l'argent mis de côté (ce n'est ni une dépense ni un revenu). */
A.cashMove = (d) => {
  const acc = S.accounts.find((a) => a.id === d.id), sign = +d.k;
  const sh = openSheet(sign > 0 ? "Ajouter des espèces" : "Retirer des espèces", amountField(), {
    stack: true, doneLabel: sign > 0 ? "Ajouter" : "Retirer",
    done: () => {
      const v = Math.abs(parseAmount(sheetVal("a", sh)));
      if (!v) { toast("Indique un montant"); return false; }
      const cur = M.balanceAt(S, acc) || 0;
      acc.anchor = { date: todayStr(), bal: Math.round((cur + sign * v) * 100) / 100, src: "saisi", at: Date.now() };
      acc.cashLog = [...(acc.cashLog || []), { d: todayStr(), a: sign * v }].slice(-50);
      closeAll(); commit(sign > 0 ? `${eur(v)} mis de côté` : `${eur(v)} retirés`);
      setTimeout(() => accountSheet(acc), 420);
    },
  });
};
A.delAccount = (d) => {
  const a = S.accounts.find((x) => x.id === d.id);
  const n = S.tx.filter((t) => t.acc === a.id).length;
  if (!confirm(`Supprimer « ${a.name} »${n ? ` et ses ${n} opérations` : ""} ?`)) return;
  S.accounts = S.accounts.filter((x) => x.id !== a.id); S.tx = S.tx.filter((t) => t.acc !== a.id); S.positions = S.positions.filter((p) => p.acc !== a.id);
  closeAll(); commit("Compte supprimé");
};

// ---- devises : chaque ligne garde son cours dans sa devise (USD, CAD…) ; p.price / p.pru sont en euros
const CURS = ["EUR", "USD", "CAD", "GBP", "CHF", "JPY"];
const CUR_SYM = { EUR: "€", USD: "$", CAD: "$ CA", GBP: "£", CHF: "CHF", JPY: "¥" };
const curSym = (c) => CUR_SYM[c] || c;
const fmtCur = (v, c) => (c && c !== "EUR" ? (+v).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " " + curSym(c) : eur(v));
async function rateEur(cur) {
  if (!cur || cur === "EUR") return 1;
  S.fx = S.fx || {};
  const c = S.fx[cur];
  if (c && c.d === todayStr()) return c.rate;
  try { const rate = await fxToEur(cur, S.priceApi.key); S.fx[cur] = { rate, d: todayStr() }; return rate; }
  catch (e) { if (c) return c.rate; throw e; }
}
/** Convertit le cours et le prix de revient (dans la devise de la ligne) en euros. */
async function toEur(p) {
  const r = await rateEur(p.cur);
  if (p.priceN !== "" && p.priceN != null) p.price = Math.round(p.priceN * r * 10000) / 10000;
  p.pru = p.pruN !== "" && p.pruN != null ? Math.round(p.pruN * r * 10000) / 10000 : "";
  p.fx = r;
}
async function updateQuote(p) {
  let q;
  try { q = await fetchQuote(p, S.priceApi.key); delete p.qErr; }
  catch (e) {
    // bourse hors offre gratuite : on cherche la même action sur une bourse gratuite (souvent le NASDAQ / NYSE)
    const alt = /offre gratuite/.test(e.message) ? await freeListing(p, S.priceApi.key).catch(() => null) : null;
    if (!alt) { p.qErr = e.message; throw e; }
    const old = p.cur || "EUR", nc = (alt.currency || old).toUpperCase();
    if (p.pruN !== "" && p.pruN != null && nc !== old) { try { p.pruN = Math.round((p.pruN * (await rateEur(old))) / (await rateEur(nc)) * 10000) / 10000; } catch {} }
    Object.assign(p, { symbol: alt.symbol, mic: alt.mic || "", cur: nc }); delete p.curOk; delete p.exch;
    try { q = await fetchQuote(p, S.priceApi.key); delete p.qErr; } catch (e2) { p.qErr = e2.message; throw e2; }
  }
  if (p.priceN == null && p.pru !== "" && p.pru != null && !p.cur) p.pruN = p.pru; // anciennes lignes : PRU saisi dans la devise
  p.priceN = q.price; if (q.currency) p.cur = q.currency;
  if (q.curOk) p.curOk = true;
  if (q.exchange) p.exch = q.exchange;
  await toEur(p); p.priceDate = todayStr(); p.priceAt = Date.now();
}

A.position = (d) => {
  const p = d.id ? S.positions.find((x) => x.id === d.id) : { id: uid(), acc: d.acc, name: "", symbol: "", qty: "", pru: "", price: "", cur: "EUR" };
  const isNew = !d.id;
  const cur = p.cur || "EUR", pN = p.priceN ?? p.price, ruN = p.pruN ?? p.pru;
  const sh = openSheet(isNew ? "Nouvelle ligne" : p.name, section("", `<div class="field"><label>Nom</label><input name="pname" value="${esc(p.name)}" placeholder="Ex. Air Liquide" autocomplete="off"></div>
      <div class="symres"></div>
      <div class="field"><label>Symbole</label><input name="symbol" value="${esc(p.symbol || "")}" placeholder="trouvé tout seul" autocapitalize="characters"></div>
      <div class="field"><label>Quantité</label><input name="qty" inputmode="decimal" value="${p.qty}"></div>
      <div class="field"><label>Devise</label><select name="cur">${[...new Set([...CURS, cur])].map((c) => `<option value="${c}" ${c === cur ? "selected" : ""}>${c === "EUR" ? "Euro (€)" : c === "USD" ? "Dollar US ($)" : c === "CAD" ? "Dollar canadien ($ CA)" : c === "GBP" ? "Livre (£)" : c === "CHF" ? "Franc suisse" : c === "JPY" ? "Yen (¥)" : c}</option>`).join("")}</select></div>
      <div class="field"><label>Prix de revient</label><input name="pru" inputmode="decimal" value="${ruN}" placeholder="facultatif"><span class="muted cu">${curSym(cur)}</span></div>
      <div class="field"><label>Cours actuel</label><input name="price" inputmode="decimal" value="${pN}" placeholder="mis à jour tout seul"><span class="muted cu">${curSym(cur)}</span></div>
      ${cur !== "EUR" && p.price ? `<div class="row"><div class="main">Soit</div><div class="v muted">${eur(p.price)} · 1 ${cur} = ${(p.fx || 0).toFixed(4).replace(".", ",")} €</div></div>` : ""}`,
    { foot: "Cours et prix de revient dans la devise de l’action (comme dans Revolut) : l’app les convertit en euros au taux du jour. Avec une clé Twelve Data (Réglages), le cours et la devise se mettent à jour tout seuls." })
    + (isNew ? "" : `<div class="section"><button class="btn danger" data-a="delPosition" data-id="${p.id}">Supprimer la ligne</button></div>`), {
    stack: true, doneLabel: isNew ? "Ajouter" : "OK",
    done: async () => {
      const sym0 = p.symbol, mic0 = p.mic;
      p.name = sheetVal("pname", sh); p.symbol = sheetVal("symbol", sh).toUpperCase(); p.qty = num(sheetVal("qty", sh));
      p.mic = sh.dataset.mic || p.mic || "";
      if (p.symbol !== sym0 || p.mic !== mic0) { delete p.curOk; delete p.exch; } // autre action : devise et bourse à revérifier p.cur = sheetVal("cur", sh) || "EUR";
      p.pruN = parseAmount(sheetVal("pru", sh)) || "";
      const pr = parseAmount(sheetVal("price", sh));
      if (!isNaN(pr)) { p.priceN = pr; p.priceDate = todayStr(); }
      if (!p.name) { toast("Donne un nom"); return false; }
      if (p.symbol && S.priceApi.key) { try { await updateQuote(p); } catch (e) { toast(e.message); } }
      try { await toEur(p); } catch (e) { toast(e.message); }
      if (isNew) S.positions.push(p);
      closeAll(); commit("Enregistré");
      setTimeout(() => accountSheet(S.accounts.find((a) => a.id === p.acc)), 350);
      return false;
    },
  });
  let tm;
  sh.querySelector('[name="cur"]').addEventListener("change", (e) => sh.querySelectorAll(".cu").forEach((x) => (x.textContent = curSym(e.target.value))));
  sh.querySelector('[name="pname"]').addEventListener("input", (e) => {
    clearTimeout(tm);
    const q = e.target.value.trim();
    if (q.length < 2 || !S.priceApi.key) return;
    tm = setTimeout(async () => {
      try {
        const res = (await searchSymbol(q, S.priceApi.key)).slice(0, 6);
        sh.querySelector(".symres").innerHTML = res.map((r, i) => `<button class="row" data-a="pickSym" data-i="${i}"><div class="main"><div class="t">${esc(r.name)}</div><div class="s">${esc(r.symbol)} · ${esc(r.exchange)} · ${esc(r.currency)}${r.free ? "" : " · pas dans l’offre gratuite"}</div></div></button>`).join("");
        sh._sym = res;
      } catch {}
    }, 400);
  });
};
A.pickSym = (d, el) => {
  const sh = el.closest(".sheet"), r = sh._sym[+d.i];
  sh.querySelector('[name="symbol"]').value = r.symbol; sh.querySelector('[name="pname"]').value = r.name; sh.dataset.mic = r.mic || "";
  const cs = sh.querySelector('[name="cur"]'), c = (r.currency || "").toUpperCase();
  if (c) { if (![...cs.options].some((o) => o.value === c)) cs.add(new Option(c, c)); cs.value = c; cs.dispatchEvent(new Event("change")); }
  sh.querySelector(".symres").innerHTML = "";
};
A.delPosition = (d) => { const p = S.positions.find((x) => x.id === d.id); S.positions = S.positions.filter((x) => x.id !== d.id); closeAll(); commit("Ligne supprimée"); setTimeout(() => accountSheet(S.accounts.find((a) => a.id === p.acc)), 350); };

function goalSheet(g = null) {
  const isNew = !g;
  const st = { color: g ? g.color : INDIGO, icon: g ? g.icon : "plane" };
  const sh = openSheet(isNew ? "Nouvel objectif" : g.name, section("", `<div class="field"><label>Nom</label><input name="name" value="${esc(g ? g.name : "")}" placeholder="Ex. Vacances en Italie"></div>
    <div class="field"><label>Objectif</label><input name="target" inputmode="decimal" value="${g ? g.target : ""}" placeholder="1 500"><span class="muted">€</span></div>
    <div class="field"><label>Déjà de côté</label><input name="saved" inputmode="decimal" value="${g ? g.saved : ""}" placeholder="0"><span class="muted">€</span></div>
    <div class="field"><label>Pour le</label><input name="date" type="date" value="${g ? g.date || "" : ""}"></div>`, { foot: "Mets à jour « Déjà de côté » quand tu ajoutes de l’argent : l’app recalcule combien mettre chaque mois." })
    + `<div class="section"><div class="section-h"><span class="cap">Icône</span></div><div class="icongrid" style="--c:${st.color}">${["plane", "car", "house", "gift", "shield", "baby", "heart", "book", "phone", "game", "paw", "coins"].map((n) => `<button data-a="pickIcon" data-k="${n}" class="${n === st.icon ? "on" : ""}" aria-label="Icône ${n}">${icon(n, 21, 2)}</button>`).join("")}</div></div>`
    + (isNew ? "" : `<div class="section"><button class="btn danger" data-a="delGoal" data-id="${g.id}">Supprimer l’objectif</button></div>`), {
    doneLabel: isNew ? "Créer" : "OK",
    done: () => {
      const name = sheetVal("name", sh), target = num(sheetVal("target", sh));
      if (!name || !target) { toast("Donne un nom et un montant"); return false; }
      const x = g || { id: uid() };
      Object.assign(x, { name, target: Math.abs(target), saved: Math.abs(num(sheetVal("saved", sh))), date: sheetVal("date", sh), color: st.color, icon: st.icon });
      if (isNew) S.goals.push(x);
      commit(isNew ? "Objectif créé" : "Enregistré");
    },
  });
  sh._st = st;
}
A.delGoal = (d) => { S.goals = S.goals.filter((g) => g.id !== d.id); closeAll(); commit("Objectif supprimé"); };

/** Prime : on donne le mois où elle est reçue (fiche de paie) ; elle est rangée au mois d'avant, celui où elle a été gagnée. */
function primeSheet(p = null) {
  const paid0 = p ? p.paid || shiftMonth(p.month, 1) : todayStr().slice(0, 7);
  const sh = openSheet(p ? deMois(p.month, "Prime") : "Nouvelle prime", amountField(p ? String(p.brut).replace(".", ",") : "") + section("", `<div class="field"><label>Reçue en</label><input name="m" type="month" value="${paid0}"></div>
    <div class="row"><div class="main"><div class="t pof">—</div></div><div class="v pos pnet">${p ? eur(p.net) : "—"}</div></div>`,
  { foot: `Montant brut de la fiche de paie. Payée le mois d’après : reçue en décembre = prime de novembre. Net = brut − ${S.primeRates.cotis} % de cotisations − ${S.primeRates.pas} % d’impôt à la source.` })
    + (p ? `<div class="section"><button class="btn danger" data-a="delPrime" data-id="${p.id}">Supprimer</button></div>` : ""), {
    doneLabel: p ? "OK" : "Ajouter",
    done: () => {
      const brut = Math.abs(num(sheetVal("a", sh)));
      if (!brut) { toast("Indique le montant brut"); return false; }
      const paid = sheetVal("m", sh) || todayStr().slice(0, 7), month = shiftMonth(paid, -1);
      if (p) unsyncPrime(p);
      const x = p || S.primes.find((y) => y.month === month) || { id: uid() };
      Object.assign(x, { month, paid, brut, net: M.primeNet(S, brut) });
      if (!S.primes.includes(x)) S.primes.push(x);
      S.primes.sort((u, v) => (u.month < v.month ? 1 : -1));
      syncPrime(x);
      commit(deMois(month, "Prime") + " · " + eur(x.net) + " net");
    },
  });
  const upd = () => {
    const b = Math.abs(num(sheetVal("a", sh))), pm = sheetVal("m", sh);
    sh.querySelector(".pnet").textContent = b ? eur(M.primeNet(S, b)) : "—";
    sh.querySelector(".pof").textContent = pm ? deMois(shiftMonth(pm, -1), "Prime") + " (net)" : "Net";
  };
  sh.addEventListener("input", upd); upd();
}
/** La prime compte dans « Mon mois » du mois où elle est reçue. */
function syncPrime(x) { const o = sm(x.paid); o.prime = x.net; o.primeBrut = x.brut; }
function unsyncPrime(x) { const o = M.simpleState(S).months[x.paid]; if (o && o.primeBrut === x.brut) { delete o.prime; delete o.primeBrut; } }
A.delPrime = (d) => { const x = S.primes.find((p) => p.id === d.id); if (x && x.paid) unsyncPrime(x); S.primes = S.primes.filter((p) => p.id !== d.id); closeAll(); commit("Prime supprimée"); };

function reimbSheet(r = null, pre = null, stack = false) {
  const v = r || pre || {};
  const sh = openSheet(r ? "Remboursement attendu" : "J’attends un remboursement", amountField(v.a ? String(v.a).replace(".", ",") : "") + section("", `<div class="field"><label>Pour</label><input name="l" value="${esc(v.l || "")}" placeholder="Ex. Dentiste"></div>
    <div class="field"><label>De la part de</label><input name="from" value="${esc(v.from || "")}" placeholder="Mutuelle, employeur, Léa…"></div>
    <div class="field"><label>Depuis le</label><input name="d" type="date" value="${v.d || todayStr()}"></div>`, { foot: "Quand un virement de ce montant arrive sur un relevé, l’app le coche toute seule." })
    + (r ? `<div class="section"><button class="btn tinted" data-a="reimbDone" data-id="${r.id}">C’est reçu</button></div><div class="section"><button class="btn danger" data-a="delReimb" data-id="${r.id}">Supprimer</button></div>` : ""), {
    stack, doneLabel: r ? "OK" : "Ajouter",
    done: () => {
      const a = Math.abs(num(sheetVal("a", sh)));
      if (!a) { toast("Indique un montant"); return false; }
      const x = r || { id: uid(), done: false };
      Object.assign(x, { a, l: sheetVal("l", sh) || "Remboursement", from: sheetVal("from", sh), d: sheetVal("d", sh) || todayStr(), c: v.c || "" });
      if (!r) S.reimb.push(x);
      if (stack) { Store.save(S); toast("Remboursement attendu ajouté"); return true; }
      closeAll(); commit(r ? "Enregistré" : "Remboursement attendu ajouté"); return false;
    },
  });
}
A.reimbDone = (d) => { const r = S.reimb.find((x) => x.id === d.id); r.done = true; r.doneDate = todayStr(); closeAll(); commit("Coché comme reçu"); };
A.delReimb = (d) => { S.reimb = S.reimb.filter((x) => x.id !== d.id); closeAll(); commit("Supprimé"); };

function simSheet() {
  // base : ce qu'il te reste pour vivre ce mois-ci dans « Mon mois »
  const m0 = curMonth(), r0 = M.simpleMonth(S, m0), nw = M.netWorth(S);
  const daysLeft = daysIn(m0) - +todayStr().slice(8, 10) + 1;
  const sh = openSheet("Simulateur", `<div class="seg" style="margin-top:4px"><button data-a="simTab" data-k="save" class="on">Épargner</button><button data-a="simTab" data-k="buy">Acheter</button></div>
    <div data-sim="save">${section("", `<div class="field"><label>Je mets</label><input name="sm" inputmode="decimal" value="${M.simpleState(S).save || 200}"><span class="muted">€ / mois</span></div>
      <div class="field"><label>J’ai déjà</label><input name="ss" inputmode="decimal" value="${Math.max(0, Math.round(nw.net - (nw.locked || 0)))}"><span class="muted">€</span></div>
      <div class="field"><label>Je vise</label><input name="st" inputmode="decimal" value="3000"><span class="muted">€</span></div>
      <div class="field"><label>Taux</label><input name="sr" inputmode="decimal" value="2,4"><span class="muted">% / an</span></div>`)}
      <div class="sum simout" style="text-align:center"></div></div>
    <div data-sim="buy" class="hidden">${section("", `<div class="field"><label>Achat de</label><input name="ba" inputmode="decimal" value="150"><span class="muted">€</span></div>`)}
      <div class="sum buyout" style="text-align:center"></div>
      <div class="section"><button class="btn tinted" data-a="simAddBuy">${icon("plus", 20)} L’ajouter à mes dépenses du mois</button></div></div>`);
  const calc = () => {
    const m = num(sheetVal("sm", sh)), s0 = num(sheetVal("ss", sh)), t = num(sheetVal("st", sh)), r = num(sheetVal("sr", sh));
    const n = M.monthsToReach(s0, m, t, r);
    const when = n != null ? monthLabel(shiftMonth(todayStr().slice(0, 7), n)).toLowerCase() : null;
    sh.querySelector(".simout").innerHTML = n == null ? `<div class="per">Augmente le montant mensuel pour y arriver.</div>`
      : `<div class="lbl">Objectif atteint en</div><div class="big">${plural(n, "mois", "mois")}</div><div class="per">soit en <b>${when}</b> · dans 1 an : <b class="num">${eur0(M.valueAfter(s0, m, 12, r))}</b></div>`;
    const a = num(sheetVal("ba", sh));
    const left = r0.left - a;
    sh.querySelector(".buyout").innerHTML = `<div class="lbl">Il te resterait pour vivre ce mois-ci</div><div class="big ${left < 0 ? "bad" : ""}">${eur0(left)}</div>
      <div class="per">au lieu de ${eur0(r0.left)} · soit <b class="num">${eur0(Math.max(0, left / daysLeft))} par jour</b> jusqu’à la fin du mois</div>`;
  };
  sh.addEventListener("input", calc); calc();
}
A.simAddBuy = (d, el) => {
  const sh = el.closest(".sheet"), a = Math.abs(num(sheetVal("ba", sh)));
  if (!a) return toast("Indique un montant");
  const o = sm(curMonth()); o.exp = o.exp || []; o.exp.push({ id: uid(), l: "Achat", a });
  closeAll(); ui.tab = "smois"; ui.sMonth = curMonth(); commit("Ajouté à tes dépenses du mois");
};
A.simTab = (d, el) => { const sh = el.closest(".sheet"); sh.querySelectorAll(".seg button").forEach((b) => b.classList.toggle("on", b === el)); sh.querySelectorAll("[data-sim]").forEach((x) => x.classList.toggle("hidden", x.dataset.sim !== d.k)); };

function bilanSheet(pid) {
  const p = M.months(S).find((x) => x.id === pid);
  if (!p) return;
  const b = M.bilan(S, p);
  const goals = S.goals.slice(0, 3).map((g) => { const st = M.goalStatus(g); return `<div style="margin:8px 0"><div style="display:flex;justify-content:space-between;font-size:15px;margin-bottom:6px"><span>${esc(g.name)}</span><span class="num muted">${Math.round(st.pct * 100)} %</span></div>${bar(st.pct, g.color || INDIGO)}</div>`; }).join("");
  openSheet("Bilan de " + p.title.toLowerCase(), `<div class="sum" style="text-align:center;margin-top:6px"><div class="lbl">Tu as ${b.saved >= 0 ? "mis de côté" : "dépensé plus que tes rentrées de"}</div>
      <div class="big ${b.saved >= 0 ? "pos" : "bad"}">${eur0(Math.abs(b.saved))}</div><div class="per">du ${longDate(p.start)} au ${longDate(p.end)}</div></div>
    <div class="stat3"><div><b>${eur0(b.t.inc)}</b><span>rentrées</span></div><div><b>${eur0(b.t.out)}</b><span>dépenses</span></div><div><b style="color:${b.vsAvg == null ? "inherit" : b.vsAvg <= 0 ? GREEN : RED}">${b.vsAvg == null ? "—" : (b.vsAvg > 0 ? "+" : "−") + Math.abs(b.vsAvg) + " %"}</b><span>vs ta moyenne</span></div></div>
    ${b.top || b.biggest ? section("", `${b.top ? `<div class="row ind">${ic(cat(b.top.c))}<div class="main"><div class="t">${esc(cat(b.top.c).name)}</div><div class="s">Ta plus grosse catégorie</div></div><div class="v">${eur0(b.top.v)}</div></div>` : ""}
      ${b.biggest ? `<div class="row ind">${ic(cat(b.biggest.c))}<div class="main"><div class="t">${esc(prettyLabel(b.biggest.l))}</div><div class="s">Ta plus grosse dépense · ${longDate(b.biggest.d)}</div></div><div class="v">${eur0(-b.biggest.a)}</div></div>` : ""}`) : ""}
    ${goals ? hcard(INDIGO, "target", "Tes objectifs", "", goals) : ""}
    <div class="section"><button class="btn" data-a="bilanOk" data-k="${p.id}">Commencer le nouveau mois</button></div>`);
}
A.bilanOk = (d) => { if (d.k > (S.bilanSeen || "")) S.bilanSeen = d.k; closeAll(); commit(); };

/** Après un import : solde manquant demandé, puis les dépenses à classer. */
function nextAfterImport() {
  const nb = S.accounts.find((a) => !a.anchor && (a.type === "courant" || a.type === "joint" || a.type === "livret"));
  if (nb) return;            // la feuille du solde est ouverte, on reviendra ici après
  ui.afterImport = false;
  if (M.toClassify(S).length) classifySheet();
}

/** Une question par commerçant inconnu ; le choix devient une règle pour les prochaines fois. */
function classifySheet(i = 0) {
  const list = M.toClassify(S);
  if (!list.length) { closeAll(); commit("Tout est classé"); return; }
  const g = list[Math.min(i, list.length - 1)];
  const sh = openSheet(`À classer · ${Math.min(i, list.length - 1) + 1} sur ${list.length}`, `<div style="text-align:center;padding:2px 16px 14px">
      <div style="font-size:22px;font-weight:700">${esc(prettyLabel(g.l))}</div>
      <div class="foot" style="margin:4px 0 0">${esc(g.l)}</div>
      <div class="kpi ${amountCls(g.total)}" style="font-size:26px;margin-top:8px">${signedEur(g.total)}</div>
      <div class="s">${g.n > 1 ? plural(g.n, "opération", "opérations") + " · " : ""}dernière ${relDay(g.last).toLowerCase()}</div></div>
    <div class="section"><div class="section-h"><span class="cap">Où ranger ${g.n > 1 ? "ces dépenses" : "cette dépense"} ?</span></div>${catGrid("", g.total < 0 ? spendCats : null)}</div>
    <p class="foot" style="margin:0 20px 12px">L’app s’en souviendra : les prochains paiements chez ce commerçant seront rangés tout seuls.</p>
    <div class="section" style="display:flex;gap:10px"><button class="btn tinted" data-a="classifyNext" data-k="${i + 1}">Plus tard</button>
      <button class="btn tinted" data-a="classifyKeep" data-k="${esc(g.key)}" data-i="${i}">Laisser non classé</button></div>
    <div class="section"><button class="btn danger" data-a="classifyDel" data-k="${esc(g.key)}" data-i="${i}">Supprimer ${g.n > 1 ? "ces opérations" : "cette opération"}</button></div>`);
  sh._quick = (c) => { M.classifyGroup(S, g, c); M.snapshot(S); Store.save(S); toast(`${prettyLabel(g.l)} → ${cat(c).name}`); classifySheet(i); };
}
A.classifyNext = (d) => { const n = M.toClassify(S).length; if (+d.k >= n) { closeAll(); rerender(); return; } classifySheet(+d.k); };
A.classifyKeep = (d) => { S.classifySkip[d.k] = 1; Store.save(S); classifySheet(+d.i); };
A.classifyDel = (d) => {
  const g = M.toClassify(S).find((x) => x.key === d.k);
  if (!g) return;
  S.tx = S.tx.filter((t) => !g.ids.includes(t.id)); M.snapshot(S); Store.save(S); toast("Supprimé"); classifySheet(+d.i);
};

function rulesSheet() {
  const sh = openSheet("Règles", section("", `<div class="field"><input name="kw" placeholder="Mot du libellé, ex. PICARD" style="text-align:left" autocapitalize="characters"></div>`,
    { foot: "Choisis la catégorie puis touche Ajouter. Une règle s’applique à toutes les opérations dont le libellé contient ce mot." })
    + `<div class="section">${catGrid("")}</div>`
    + section("Règles (les premières gagnent)", S.rules.slice(0, 400).map((r, i) => `<div class="row ind">${ic(cat(r.cat), "sm")}<div class="main"><div class="t">${esc(r.kw)}</div><div class="s">${esc(cat(r.cat).name)}</div></div>
      <button class="iconbtn" style="color:var(--red)" data-a="delRule" data-i="${i}" aria-label="Supprimer la règle ${esc(r.kw)}">${icon("x", 16, 2.6)}</button></div>`).join("")), {
    doneLabel: "Ajouter",
    done: () => {
      const c = sh.dataset.cat, kw = sheetVal("kw", sh);
      if (!kw || !c) { toast("Écris un mot et choisis une catégorie"); return false; }
      const n = M.addRule(S, kw, c); commit(`Règle ajoutée${n ? ` · ${plural(n, "opération reclassée", "opérations reclassées")}` : ""}`);
    },
  });
}
A.delRule = (d) => { S.rules.splice(+d.i, 1); Store.save(S); rulesSheet(); };

function applePayHelpSheet() {
  const cats = S.categories.filter(spendCats).map((c) => c.name).join(", ");
  openSheet("Raccourci Apple Pay", `<div class="section"><div class="group" style="padding:14px 16px">
    <p style="margin-top:0"><b>Ce qu’il fait :</b> à chaque paiement Apple Pay, il note le montant et le commerçant. Commerçant connu → rangé tout seul. Nouveau → un petit menu te demande la catégorie, une seule fois.</p>
    <p><b>1. Créer le raccourci</b> (app Raccourcis → + ) nommé <code>Paiement Apple Pay</code> :</p>
    <ol class="steps">
      <li><b>Obtenir le fichier</b> <code>Raccourcis/commercants.json</code> (sans sélecteur, ne pas échouer s’il manque).</li>
      <li><b>Obtenir la valeur</b> de la clé « Commerçant » dans ce fichier.</li>
      <li><b>Si</b> aucune valeur → <b>Choisir dans le menu</b> : ${esc(cats)}. Puis <b>Définir la valeur</b> et <b>Enregistrer le fichier</b> (remplacer).</li>
      <li><b>Formater la date</b> : <code>yyyy-MM-dd HH:mm</code>.</li>
      <li><b>Texte</b> : <code>Date;Montant;Commerçant;Catégorie</code>.</li>
      <li><b>Ajouter au fichier texte</b> <code>Raccourcis/paiements-apple-pay.txt</code>.</li>
    </ol>
    <p><b>2. L’automatisation</b> : Automatisation → + → <b>Transaction</b> → ta carte → « Exécuter immédiatement » → <code>Paiement Apple Pay</code>.</p>
    <p style="margin-bottom:0"><b>3. Dans l’app</b> : Résumé → « Récupérer mes paiements Apple Pay » → iCloud Drive → Raccourcis → <code>paiements-apple-pay.txt</code>.</p>
    </div></div>`);
}

// ------------------------------------------------------------------ événements
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a]");
  if (!el || el.disabled) return;
  if (Date.now() - suppressClick < 400 && el.closest(".tabbar")) { e.preventDefault(); return; }
  const fn = A[el.dataset.a];
  if (fn) { e.preventDefault(); fn(el.dataset, el); }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSheet();
  if ((e.key === "Enter" || e.key === " ") && e.target.matches('[role="button"][data-a]')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener("input", (e) => {
  const k = e.target.dataset.in;
  if (!k) return;
  const v = e.target.value;
  if (k === "q") { ui.q = v; ui.opsLimit = 150; const pos = e.target.selectionStart; rerender(); const i = document.querySelector('[data-in="q"]'); i.focus(); i.setSelectionRange(pos, pos); return; }
  if (k === "payDay") S.pay.day = Math.min(31, Math.max(1, +v || 1));
  if (k === "payKw") S.pay.kw = v;
  if (k === "reminderDay") S.reminderDay = Math.min(28, Math.max(1, +v || 1));
  if (k === "jointBudget") S.joint.budget = num(v);
  if (k === "priceKey") { S.priceApi.key = v.trim(); S.quotesAt = 0; clearTimeout(ui.qT); ui.qT = setTimeout(autoQuotes, 2500); }
  if (k === "primeCotis") S.primeRates.cotis = num(v);
  if (k === "primePas") S.primeRates.pas = num(v);
  Store.save(S);
});
document.addEventListener("change", (e) => {
  if (e.target.dataset.in === "payModeSel") { S.pay.mode = e.target.value; Store.save(S); rerender(); }
});

// ------------------------------------------------------------------ MODE SIMPLE
// Salaire fixe et charges fixes donnés une fois ; chaque mois : primes, CAF, extras. L'épargne reste.
const isSimple = () => S.mode !== "complet";
const SIMPLE_CHARGES = ["Loyer", "Électricité et gaz", "Eau", "Internet et box", "Téléphone", "Assurances", "Mutuelle", "Transport ou essence", "Abonnements (Netflix, Spotify…)"];
const curMonth = () => todayStr().slice(0, 7);
const daysIn = (m) => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
/** « Prime de novembre », « Prime d’octobre » */
const deMois = (m, w) => { const x = monthLabel(m).split(" ")[0].toLowerCase(); return `${w} ${/^[aeiouéè]/.test(x) ? "d’" : "de "}${x}`; };
const sm = (m) => { const sp = M.simpleState(S); return (sp.months[m] = sp.months[m] || {}); };

// ------------------------------------------------------------------ premier départ : tout en 5 étapes
const SETUP_N = 5;
const stepTag = (n) => `<p class="step" style="text-align:center;color:var(--ink3);font-weight:600;font-size:13px;margin:0 0 6px">Étape ${n} sur ${SETUP_N}</p>`;
const setupNav = (next, label = "Continuer", skip = "") => `<div class="section"><button class="btn" data-a="${next}">${label}</button>
  ${skip}<button class="link" data-a="setupBack" style="display:block;margin:10px auto;min-height:44px">Retour</button></div></div>`;
function screenSetup() {
  const sp = M.simpleState(S), st = ui.setup || 1;
  if (st === 1) {
    const g0 = S.tx.length ? Math.round(M.salaryInfo(S).amount || 0) : 0, guess = sp.salaryBrut || sp.salary || (g0 >= 800 ? g0 : 0);
    return `<div class="welcome">${stepTag(1)}<h1>Ton salaire</h1><p>Ton salaire fixe, chaque mois${S.features.primes ? ", sans les primes" : ""}.</p>
      <div class="section">${amountField(guess ? String(guess).replace(".", ",") : "")}</div>
      <div class="section"><div class="group"><label class="row"><div class="main"><div class="t">C’est le brut</div><div class="s">L’app calcule le net (22 % de cotisations, à ajuster ensuite)</div></div><span class="switch"><input type="checkbox" name="brut" ${sp.salaryBrut ? "checked" : ""}><i></i></span></label></div></div>
      ${S.features.primes ? `<p class="foot" style="text-align:center;margin:0 32px 20px">Tes primes changent : tu les ajouteras chaque mois.</p>` : ""}
      <div class="section"><button class="btn" data-a="setupSalary">Continuer</button></div></div>`;
  }
  if (st === 2) {
    // charges : celles déjà données, sinon repérées dans les relevés, puis les classiques (le prêt vient plus tard)
    let rows = sp.charges.filter((c) => !c.loan).map((c) => ({ n: c.name, a: c.amount, per: c.per }));
    if (!rows.length) {
      if (S.tx.length) for (const f of M.recurring(S)) if (!f.pos && f.rhythm === "chaque mois" && !["versjoint", "jeux", "epargne", "interne", "credit"].includes(f.c)) rows.push({ n: f.name, a: f.amount });
      for (const n of SIMPLE_CHARGES) if (!rows.some((r) => norm(r.n) === norm(n))) rows.push({ n, a: "" });
    }
    return `<div class="welcome">${stepTag(2)}<h1>Tes charges fixes</h1><p>Ce qui part tous les mois. Laisse vide ce que tu n’as pas.</p>
      <div class="section"><div class="group chlist">${rows.map(chRow).join("")}</div>
      <button class="link" data-a="setupAddRow" style="margin:10px 4px;font-weight:600;min-height:44px">+ Ajouter une charge</button>
      <p class="foot">${S.tx.length ? "Les premières viennent de tes relevés : corrige ou efface. " : ""}Ton prêt immo, c’est à l’étape 5. Une charge payée une fois par an ? Tu pourras la mettre « par an » dans l’onglet Charges.</p></div>
      ${setupNav("setupDone")}`;
  }
  if (st === 3) {
    const cs = sp.cafStart || curMonth(), cv = (sp.months[cs] || {}).caf;
    return `<div class="welcome">${stepTag(3)}<h1>CAF et épargne</h1><p>Ce qui revient souvent : réglé une fois, l’app s’en souvient.</p>
      <div class="section"><div class="group"><label class="row"><div class="main"><div class="t">Je touche la prime d’activité (CAF)</div><div class="s">Versée par trimestre : redemandée tous les 3 mois</div></div><span class="switch"><input type="checkbox" name="hascaf" ${sp.noCaf ? "" : "checked"}><i></i></span></label>
        <div class="field"><label>Montant</label><input name="caf" inputmode="decimal" value="${cv != null ? String(cv).replace(".", ",") : ""}" placeholder="0"><span class="muted">€</span></div>
        <div class="field"><label>1er versement</label><input name="cafStart" type="month" value="${cs}"></div></div></div>
      <div class="section"><div class="group"><div class="field"><label>Mis de côté chaque mois</label><input name="save" inputmode="decimal" value="${sp.save ? String(sp.save).replace(".", ",") : ""}" placeholder="0"><span class="muted">€</span></div></div>
        <p class="foot">Ce que tu mets en épargne tous les mois (livret, assurance vie…). Tu le règles compte par compte à l’étape suivante.</p></div>
      ${setupNav("setupStep3")}`;
  }
  if (st === 4) {
    const accs = S.accounts.filter((a) => !a.closed && !a.hidden && ["livret", "especes"].includes(a.type));
    const rows = accs.length ? accs.map((a) => ({ id: a.id, n: a.name, b: M.balanceAt(S, a) ?? "", m: (a.auto && a.auto.amount) || "" }))
      : ["Livret A", "Assurance vie", ""].map((n) => ({ n, b: "", m: "" }));
    return `<div class="welcome">${stepTag(4)}<h1>Ton épargne</h1><p>Tes livrets, ton assurance vie, tes poches Revolut… avec ce qu’il y a dessus aujourd’hui.</p>
      <div class="section"><div class="group svlist"><div class="svrow svh"><span>Compte</span><span>Solde</span><span>+ / mois</span></div>${rows.map(svRow).join("")}</div>
      <button class="link" data-a="setupAddSv" style="margin:10px 4px;font-weight:600;min-height:44px">+ Ajouter un compte</button>
      <p class="foot">« + / mois » : ce que tu verses tous les mois, le solde monte tout seul. Assurance vie, PEL, parts sociales sont rangés en « bloqué ». Tes actions, tu les ajoutes ensuite dans l’onglet Épargne.</p></div>
      ${setupNav("setupStep4")}`;
  }
  if (st === 5) {
    const acc = S.accounts.find((a) => a.type === "credit" && !a.closed), ls = acc && acc.loan && M.loanStatus(acc.loan);
    if (ls) return `<div class="welcome">${stepTag(5)}<h1>Ton prêt immo</h1><p>C’est noté : ${eur(ls.payment)} par mois, encore ${eur0(ls.crd)} à rembourser, fini en ${monthLabel(ls.end).toLowerCase()}.</p>
      <div class="section"><button class="btn tinted" data-a="setupLoanPdf">${icon("down", 20)} Remplacer par mes tableaux (PDF)</button></div>
      ${setupNav("setupFinish", "C’est tout bon")}`;
    return `<div class="welcome">${stepTag(5)}<h1>Ton prêt immo</h1><p>Le plus simple : donne les tableaux d’amortissement de la banque (un PDF par prêt), l’app lit tout.</p>
      <div class="section"><button class="btn" data-a="setupLoanPdf">${icon("down", 20)} Choisir mes tableaux (PDF)</button></div>
      <div class="section"><div class="section-h"><span class="cap">Ou à la main</span></div><div class="group">
        <div class="field"><label>Emprunté</label><input name="lamount" inputmode="decimal" placeholder="200 000"><span class="muted">€</span></div>
        <div class="field"><label>Taux</label><input name="lrate" inputmode="decimal" placeholder="3,5"><span class="muted">%</span></div>
        <div class="field"><label>Durée</label><input name="lyears" inputmode="decimal" placeholder="25"><span class="muted">ans</span></div>
        <div class="field"><label>1re échéance</label><input name="lstart" type="date"></div></div>
        <p class="foot">Plusieurs prêts ? Importe les PDF, ou ajoute les autres ensuite dans Épargne → Prêt immobilier.</p></div>
      ${setupNav("setupFinish", "Continuer", `<button class="link" data-a="setupNoLoan" style="display:block;margin:14px auto 0;min-height:44px;font-weight:600">Je n’ai pas de prêt</button>`)}`;
  }
  return "";
}
const svRow = (r) => `<div class="svrow"><input type="hidden" name="sid" value="${r.id || ""}"><input name="sn" value="${esc(r.n)}" placeholder="Nom" aria-label="Nom du compte">
  <input name="sb" inputmode="decimal" value="${r.b === "" || r.b == null ? "" : String(Math.round(r.b * 100) / 100).replace(".", ",")}" placeholder="0" aria-label="Solde aujourd’hui">
  <input name="sm" inputmode="decimal" value="${r.m === "" || r.m == null ? "" : String(r.m).replace(".", ",")}" placeholder="0" aria-label="Versé chaque mois"></div>`;
const chRow = (r) => `<div class="chrow"><input name="cn" value="${esc(r.n)}" placeholder="Nom" aria-label="Nom"><input name="ca" inputmode="decimal" value="${r.a === "" || r.a == null ? "" : String(r.a).replace(".", ",")}" placeholder="0" aria-label="Montant par mois"><span class="muted">€</span>${r.per === "an" ? `<input type="hidden" name="cp" value="an">` : `<input type="hidden" name="cp" value="">`}</div>`;
const setupGo = (n) => { ui.setup = n; Store.save(S, true); render(); window.scrollTo(0, 0); };
A.setupSalary = () => {
  let v = Math.abs(num(document.querySelector('.welcome input[name="a"]').value));
  const sp = M.simpleState(S);
  if (document.querySelector('.welcome [name="brut"]')?.checked) { sp.salaryBrut = v; v = M.primeNet(S, v); } else delete sp.salaryBrut;
  sp.salary = v; setupGo(2); };
A.setupBack = () => setupGo(Math.max(1, (ui.setup || 1) - 1));
A.setupAddRow = () => { const g = document.querySelector(".chlist"); g.insertAdjacentHTML("beforeend", chRow({ n: "", a: "" })); g.lastElementChild.querySelector("input").focus(); };
A.setupAddSv = () => { const g = document.querySelector(".svlist"); g.insertAdjacentHTML("beforeend", svRow({ n: "", b: "", m: "" })); g.lastElementChild.querySelector('[name="sn"]').focus(); };
A.setupDone = () => {
  const sp = M.simpleState(S);
  const loanCh = sp.charges.filter((c) => c.loan);
  sp.charges = [...loanCh, ...[...document.querySelectorAll(".chrow")].map((r) => ({ id: uid(), name: r.querySelector('[name="cn"]').value.trim(), amount: Math.abs(num(r.querySelector('[name="ca"]').value)), per: r.querySelector('[name="cp"]').value || "mois" }))
    .filter((c) => c.name && c.amount > 0)];
  setupGo(3);
};
A.setupStep3 = () => {
  const sp = M.simpleState(S), q = (n) => document.querySelector(`.welcome [name="${n}"]`);
  sp.noCaf = !q("hascaf").checked;
  if (!sp.noCaf) {
    const st = q("cafStart").value;
    if (/^\d{4}-\d{2}$/.test(st)) sp.cafStart = st;
    const v = q("caf").value.trim();
    if (v !== "") { const m = sp.cafStart && sp.cafStart <= curMonth() ? sp.cafStart : curMonth(); sp.months[m] = sp.months[m] || {}; sp.months[m].caf = Math.abs(num(v)); }
  }
  sp.save = Math.abs(num(q("save").value)) || 0;
  setupGo(4);
};
A.setupStep4 = () => {
  const today = todayStr();
  for (const r of document.querySelectorAll(".svrow:not(.svh)")) {
    const name = r.querySelector('[name="sn"]').value.trim(), id = r.querySelector('[name="sid"]').value;
    const bs = r.querySelector('[name="sb"]').value.trim(), ms = r.querySelector('[name="sm"]').value.trim();
    if (!name) continue;
    let acc = id && S.accounts.find((a) => a.id === id);
    if (!acc) { if (bs === "" && ms === "") continue; acc = M.createAccount(S, { name, type: "livret" }); acc.bank = ""; }
    acc.name = name;
    const b = num(bs);
    if (bs !== "" && (M.balanceAt(S, acc) == null || Math.abs(M.balanceAt(S, acc) - b) > 0.005)) acc.anchor = { bal: b, date: today, src: "saisi", at: Date.now() };
    const m = Math.abs(num(ms));
    if (m > 0) { if (!acc.auto || acc.auto.amount !== m) acc.auto = { amount: m, day: (acc.auto && acc.auto.day) || 1, from: today }; } else delete acc.auto;
  }
  setupGo(5);
};
A.setupLoanPdf = async () => {
  const files = await pickFile(".pdf,application/pdf", true);
  if (!files.length) return;
  const loans = [];
  for (const f of files) {
    try { const r = await readPdf(await f.arrayBuffer(), f.name); if (r.loan) loans.push(r.loan); else toast(f.name + " n’est pas un tableau d’amortissement"); }
    catch (e) { toast(e.message); }
  }
  if (!loans.length) return;
  const acc = S.accounts.find((a) => a.type === "credit" && !a.closed);
  if (acc && acc.loan) acc.loan = { parts: [] };
  applyLoanTables(loans, acc || null);
  toast(`${plural(loans.length, "prêt")} lu${loans.length > 1 ? "s" : ""}`);
  setupGo(5);
};
A.setupNoLoan = () => finishSetup();
A.setupFinish = () => {
  const q = (n) => document.querySelector(`.welcome [name="${n}"]`);
  if (q("lamount") && num(q("lamount").value) > 0) {
    const acc = M.createAccount(S, { name: "Prêt immobilier", type: "credit" });
    acc.loan = { amount: num(q("lamount").value), rate: num(q("lrate").value), months: Math.round(num(q("lyears").value) * 12), start: q("lstart").value || todayStr() };
    syncLoanCharge(acc);
  }
  finishSetup();
};
function finishSetup() {
  const sp = M.simpleState(S);
  sp.setup = true; ui.setup = null; ui.tab = "smois"; M.snapshot(S); Store.save(S, true); render(); window.scrollTo(0, 0);
  const r = M.simpleMonth(S, curMonth());
  openSheet("C’est prêt", section("", `<div class="row"><div class="main">Rentrées du mois</div><div class="v pos">${eur0(r.income)}</div></div>
    <div class="row"><div class="main">Charges fixes</div><div class="v">${eur0(r.charges)}</div></div>
    <div class="row"><div class="main">Épargne</div><div class="v">${eur0(r.save)}</div></div>
    <div class="row"><div class="main"><b>Il te reste pour vivre</b></div><div class="v"><b>${eur0(r.left)}</b></div></div>`,
    { foot: "Chaque mois : ajoute tes dépenses du mois avec le gros bouton bleu" + (S.features.primes ? ", ta prime" : "") + " et ta CAF quand l’app te la demande. Pour les stats, importe tes anciens relevés quand tu veux (onglet Stats)." })
    + `<div class="section"><button class="btn tinted" data-a="import">${icon("down", 20)} Importer mes anciens relevés</button></div>`, { doneLabel: "OK" });
}
function screenSMois() {
  const m = ui.sMonth || curMonth(), r = M.simpleMonth(S, m), isCur = m === curMonth();
  const hr = new Date().getHours();
  let h = titlebar("Mon mois", { pre: isCur ? `${hr < 5 || hr >= 18 ? "Bonsoir" : "Bonjour"} ${esc(me().name)}` : "", acts: eyeBtn() + avatarBtn() });
  h += `<div class="stepper"><button class="iconbtn" data-a="sMonth" data-k="-1" aria-label="Mois précédent">${icon("chevl", 18, 2.6)}</button>
    <div class="ttl">${esc(monthLabel(m))}${isCur ? `<div class="s">ce mois-ci</div>` : ""}</div>
    <button class="iconbtn" data-a="sMonth" data-k="1" aria-label="Mois suivant">${icon("chev", 18, 2.6)}</button></div>`;
  const per = Math.max(0, r.left) / daysIn(m);
  h += `<div class="sum"><div class="lbl">Il te reste pour vivre</div><div class="big ${r.left < 0 ? "bad" : ""}">${eur0(r.left)}</div>
    <div class="per">sur <b class="num">${eur0(r.income)}</b> de rentrées ce mois-ci</div></div>`;
  h += `<div class="section"><button class="btn big-add" data-a="sLine" data-k="exp">${icon("plus", 22, 2.6)} Ajouter une dépense</button></div>`;
  // barre : où part la paie
  if (r.income > 0) {
    const seg = [[r.charges, "#5569A0", "Charges"], [r.save, BLUE, "Épargne"], [r.expOther, ORANGE, "Dépenses"], [Math.max(0, r.left), GREEN, "Pour vivre"]].filter((x) => x[0] > 0);
    const tot = Math.max(r.income, seg.reduce((s, x) => s + x[0], 0));
    h += `<div class="hc"><div class="split">${seg.map(([v, c]) => `<i style="flex:${v / tot};background:${c}"></i>`).join("")}</div>
      <div class="legend keys">${seg.map(([v, c, l]) => `<span><b style="color:${c}">●</b> ${l} <span class="num">${eur0(v)}</span></span>`).join("")}</div></div>`;
  }
  const needP = S.features.primes && !r.primeSet, needC = !M.simpleState(S).noCaf && !r.cafSet;
  if (isCur && (needP || needC)) h += banner(GREEN, "plus", needP ? `Ajoute ta ${deMois(shiftMonth(m, -1), "prime")}${needC ? " et ta CAF" : ""}` : `Ajoute ta CAF de ${monthLabel(m).split(" ")[0].toLowerCase()}`, needC && !needP ? "Prime d’activité : le montant est gardé 3 mois" : "Mets 0 s’il n’y en a pas ce mois-ci", `data-a="sVal" data-k="${needP ? "prime" : "caf"}"`);
  const row = (k, t, s, v, opt = "") => `<button class="row" data-a="sVal" data-k="${k}" ${opt}><div class="main"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ""}</div><div class="v ${v == null ? "warn" : ""}">${v == null ? "à indiquer" : eur(v)}</div>${chev}</button>`;
  const rent = section("Rentrées", row("salary", "Salaire", `${r.salaryOverride ? "changé ce mois-ci" : "fixe"}${(r.salaryOverride ? (M.simpleState(S).months[m] || {}).salaryBrut : M.simpleState(S).salaryBrut) ? ` · ${eur((r.salaryOverride ? M.simpleState(S).months[m] : M.simpleState(S)).salaryBrut)} brut` : ""}`, r.salary)
    + (S.features.primes ? row("prime", deMois(shiftMonth(m, -1), "Prime"), r.primeSet && (M.simpleState(S).months[m] || {}).primeBrut ? `${eur(M.simpleState(S).months[m].primeBrut)} brut · net calculé` : "montant brut", r.primeSet ? r.prime : null) : "")
    + (M.simpleState(S).noCaf && !r.cafSet ? "" : row("caf", "CAF", r.cafSet ? (r.cafFrom === m ? "gardée jusqu’au prochain trimestre" : `reprise de ${monthLabel(r.cafFrom).split(" ")[0].toLowerCase()}`) : "prime d’activité, tous les 3 mois", r.cafSet ? r.caf : null))
    + r.incMonthly.map((x) => `<button class="row" data-a="sInc" data-id="${x.id}"><div class="main"><div class="t">${esc(x.name)}</div><div class="s">tous les mois</div></div><div class="v pos">${eur(x.amount)}</div>${chev}</button>`).join("")
    + M.simpleState(S).incomes.filter((x) => ((M.simpleState(S).months[m] || {}).incOff || []).includes(x.id)).map((x) => `<button class="row" data-a="sIncOn" data-id="${x.id}" style="opacity:.55"><div class="main"><div class="t">${esc(x.name)}</div><div class="s">pas ce mois-ci · toucher pour la remettre</div></div><div class="v">${eur(x.amount)}</div></button>`).join("")
    + r.inc.map((x) => `<button class="row" data-a="sLine" data-k="inc" data-id="${x.id}"><div class="main"><div class="t">${esc(x.l)}</div></div><div class="v pos">${eur(x.a)}</div>${chev}</button>`).join("")
    + `<button class="row" data-a="sLine" data-k="inc"><div class="main" style="color:var(--accent)">Ajouter une rentrée</div></button>`,
  { action: `<span class="muted num" style="font-size:15px">${eur0(r.income)}</span>` });
  // sorties fixes en haut (les mêmes chaque mois), puis les dépenses prévues de ce mois
  const sp0 = M.simpleState(S);
  h += `<div class="section"><div class="section-h"><h2 class="lk">${icon("lock", 18, 2.4)}Fixe chaque mois</h2><span class="muted num" style="font-size:15px">${eur0(r.charges + r.save)}</span></div>
    <div class="group fixmini"><button class="fx" data-a="tab" data-k="charges"><span>Charges fixes <i>· ${plural(sp0.charges.length, "charge")}</i></span><b class="num">${eur0(r.charges)}</b></button>
    <button class="fx" data-a="sVal" data-k="save"><span>Épargne</span><b class="num">${eur0(r.save)}</b></button></div></div>`;
  h += r.exp.length ? section("Dépenses pour ce mois", r.exp.map((x) => `<button class="row" data-a="sLine" data-k="exp" data-id="${x.id}"><div class="main"><div class="t">${esc(x.l)}</div></div><div class="v">${eur(x.a)}</div>${chev}</button>`).join(""),
    { action: `<span class="muted num" style="font-size:15px">${eur0(r.expOther)}</span>` })
    : `<div class="section"><div class="section-h"><h2>Dépenses pour ce mois</h2></div><p class="foot" style="margin-top:0">Aucune dépense pour l’instant. Courses, sorties, garage, cadeau… ajoute-les avec le gros bouton : le reste se recalcule.</p></div>`;
  h += rent;
  return h;
}
A.sMonth = (d) => { ui.sMonth = shiftMonth(ui.sMonth || curMonth(), +d.k); rerender(); };
A.sVal = (d) => {
  if (d.k === "prime") return primeBrutSheet();
  if (d.k === "salary") return salarySheet();
  const m = ui.sMonth || curMonth(), r = M.simpleMonth(S, m), sp = M.simpleState(S), k = d.k;
  const T = { salary: "Salaire", prime: "Primes", caf: "CAF", save: "Épargne" }[k];
  const cur = { salary: r.salary, prime: r.primeSet ? r.prime : "", caf: r.cafSet ? r.caf : "", save: r.save }[k];
  const cafNote = k === "caf" ? section("", `<div class="field"><label>1er versement</label><input name="cafStart" type="month" value="${sp.cafStart || ""}"></div>`,
    { foot: `Prime d’activité : le montant est repris jusqu’au trimestre suivant${sp.cafStart ? ` (${[0, 3, 6, 9].map((i) => monthLabel(shiftMonth(sp.cafStart, i)).split(" ")[0].toLowerCase()).join(", ")}…)` : ""}. Ces mois-là, l’app te redemande le montant.` }) : "";
  const all = k === "salary" || k === "save";
  const sh = openSheet(T + " · " + monthLabel(m).split(" ")[0].toLowerCase(), amountField(cur === "" ? "" : String(cur).replace(".", ","))
    + (all ? section("", `<label class="row"><div class="main"><div class="t">Tous les mois</div><div class="s">${k === "salary" ? "Ton salaire fixe change" : "Le même montant chaque mois"}</div></div><span class="switch"><input type="checkbox" name="all" ${k === "save" || !r.salaryOverride ? "checked" : ""}><i></i></span></label>`) : "")
    + (k === "prime" ? `<p class="foot" style="margin:0 20px">Mets 0 s’il n’y en a pas ce mois-ci.</p>` : cafNote), {
    done: () => {
      const v = Math.abs(num(sheetVal("a", sh))), o = sm(m);
      const allOn = sh.querySelector('[name="all"]')?.checked;
      if (all && allOn) { sp[k] = v; delete o[k]; } else o[k] = v;
      if (k === "caf") { const st = sheetVal("cafStart", sh); if (/^\d{4}-\d{2}$/.test(st)) sp.cafStart = st; }
      commit("Enregistré");
    },
  });
};
/** Salaire : en net, ou en brut avec le net calculé (mêmes taux que les primes). */
function salarySheet() {
  const m = ui.sMonth || curMonth(), sp = M.simpleState(S), o = sm(m), r = M.simpleMonth(S, m), rt = S.primeRates;
  const brut0 = r.salaryOverride ? o.salaryBrut : sp.salaryBrut;
  const isBrut = brut0 != null;
  const sh = openSheet("Salaire", amountField(String(isBrut ? brut0 : r.salary || "").replace(".", ","))
    + section("", `<label class="row"><div class="main"><div class="t">C’est le brut</div><div class="s">Sans les primes · le net se calcule tout seul</div></div><span class="switch"><input type="checkbox" name="brut" ${isBrut ? "checked" : ""}><i></i></span></label>
      <div class="bx"><div class="row"><div class="main"><div class="t">Net</div></div><div class="v pos net">—</div></div>
      <div class="field"><label>Cotisations</label><input name="cotis" inputmode="decimal" value="${String(rt.cotis).replace(".", ",")}"><span class="muted">%</span></div>
      <div class="field"><label>Impôt à la source</label><input name="pas" inputmode="decimal" value="${String(rt.pas).replace(".", ",")}"><span class="muted">%</span></div></div>
      <label class="row"><div class="main"><div class="t">Tous les mois</div><div class="s">Ton salaire fixe</div></div><span class="switch"><input type="checkbox" name="all" ${!r.salaryOverride ? "checked" : ""}><i></i></span></label>`,
    { foot: (S.features.primes ? "Salaire sans les primes : elles s’ajoutent en plus, sur leur propre ligne. " : "") + "Cotisations : environ 22 % pour un salarié du privé, 25 % pour un cadre. Impôt à la source : le taux sur ta fiche de paie. Les taux servent aussi pour les primes." }), {
    done: () => {
      const v = Math.abs(num(sheetVal("a", sh))), brut = sh.querySelector('[name="brut"]').checked;
      if (brut) S.primeRates = { cotis: num(sheetVal("cotis", sh)), pas: num(sheetVal("pas", sh)) };
      const net = brut ? M.primeNet(S, v) : v;
      if (sh.querySelector('[name="all"]').checked) { sp.salary = net; if (brut) sp.salaryBrut = v; else delete sp.salaryBrut; delete o.salary; delete o.salaryBrut; }
      else { o.salary = net; if (brut) o.salaryBrut = v; else delete o.salaryBrut; }
      commit(brut ? `Salaire net : ${eur(net)}` : "Enregistré");
    },
  });
  const calc = () => {
    const brut = sh.querySelector('[name="brut"]').checked;
    sh.querySelector(".bx").style.display = brut ? "" : "none";
    const v = Math.abs(num(sheetVal("a", sh)));
    sh.querySelector(".net").textContent = v ? eur(M.primeNet({ primeRates: { cotis: num(sheetVal("cotis", sh)), pas: num(sheetVal("pas", sh)) } }, v)) : "—";
  };
  sh.addEventListener("input", calc); sh.addEventListener("change", calc); calc();
}

/** Primes : on donne le brut, le net se calcule (cotisations + impôt à la source). */
function primeBrutSheet() {
  const m = ui.sMonth || curMonth(), o = sm(m), r = S.primeRates;
  const brut0 = o.primeBrut != null ? o.primeBrut : "";
  const sh = openSheet(deMois(shiftMonth(m, -1), "Prime"), `<p class="foot" style="text-align:center;margin:0 20px 4px">Reçue en ${monthLabel(m).split(" ")[0].toLowerCase()} · montant brut de la fiche de paie</p>` + amountField(brut0 === "" ? "" : String(brut0).replace(".", ","))
    + section("", `<div class="row"><div class="main"><div class="t">Net</div></div><div class="v pos net">—</div></div>
      <div class="field"><label>Cotisations</label><input name="cotis" inputmode="decimal" value="${String(r.cotis).replace(".", ",")}"><span class="muted">%</span></div>
      <div class="field"><label>Impôt à la source</label><input name="pas" inputmode="decimal" value="${String(r.pas).replace(".", ",")}"><span class="muted">%</span></div>`,
    { foot: "Net = brut − cotisations (environ 22 % pour un salarié du privé, 25 % pour un cadre) − ton taux de prélèvement à la source (sur ta fiche de paie). Les taux sont gardés pour les prochains mois. Mets 0 s’il n’y a pas de prime ce mois-ci." }), {
    done: () => {
      const brut = Math.abs(num(sheetVal("a", sh)));
      S.primeRates = { cotis: num(sheetVal("cotis", sh)), pas: num(sheetVal("pas", sh)) };
      const net = M.primeNet(S, brut);
      o.primeBrut = brut; o.prime = net;
      // payée le mois d'après : la prime reçue en décembre est celle de novembre
      const pm = shiftMonth(m, -1);
      S.primes = (S.primes || []).filter((p) => p.month !== pm);
      if (brut) S.primes.push({ id: uid(), month: pm, brut, net, paid: m });
      S.primes.sort((a, b) => (a.month < b.month ? 1 : -1));
      commit(brut ? `Prime nette : ${eur(net)}` : "Enregistré");
    },
  });
  const calc = () => {
    const brut = Math.abs(num(sheetVal("a", sh)));
    const net = M.primeNet({ primeRates: { cotis: num(sheetVal("cotis", sh)), pas: num(sheetVal("pas", sh)) } }, brut);
    sh.querySelector(".net").textContent = brut ? eur(net) : "—";
  };
  sh.addEventListener("input", calc); calc();
}

A.sLine = (d) => {
  const m = ui.sMonth || curMonth(), o = sm(m), list = (o[d.k] = o[d.k] || []);
  const x = d.id ? list.find((y) => y.id === d.id) : null;
  const sh = openSheet(d.k === "inc" ? "Rentrée en plus" : x ? "Dépense du mois" : "Nouvelle dépense", (!x && d.k === "exp" ? scanBlock() : "") + amountField(x ? String(x.a).replace(".", ",") : "")
    + section("", `<div class="field"><label>Pour</label><input name="l" value="${esc(x ? x.l : "")}" placeholder="${d.k === "inc" ? "Ex. Remboursement" : "Ex. Garage"}"></div>`)
    + (!x && d.k === "inc" ? section("", `<label class="row"><div class="main"><div class="t">Tous les mois</div><div class="s">Revient chaque mois à partir de celui-ci</div></div><span class="switch"><input type="checkbox" name="monthly"><i></i></span></label>`) : "")
    + (x ? `<div class="section"><button class="btn danger" data-a="sLineDel" data-k="${d.k}" data-id="${x.id}">Supprimer</button></div>` : ""), {
    doneLabel: x ? "OK" : "Ajouter",
    done: () => {
      const a = Math.abs(num(sheetVal("a", sh)));
      if (!a) { toast("Indique un montant"); return false; }
      const l = sheetVal("l", sh) || (d.k === "inc" ? "Rentrée" : "Dépense");
      if (!x && sh.querySelector('[name="monthly"]')?.checked) { M.simpleState(S).incomes.push({ id: uid(), name: l, amount: a, from: m }); commit("Ajoutée tous les mois"); return; }
      if (x) Object.assign(x, { a, l }); else list.push({ id: uid(), a, l });
      commit(x ? "Modifié" : "Ajouté");
    },
  });
  wireScan(sh, { l: "l" });
};
// rentrée de chaque mois : changer le montant, l'arrêter, ou la sauter ce mois-ci
A.sInc = (d) => {
  const m = ui.sMonth || curMonth(), sp = M.simpleState(S), x = sp.incomes.find((y) => y.id === d.id);
  const sh = openSheet(x.name, amountField(String(x.amount).replace(".", ","))
    + section("", `<div class="field"><label>Pour</label><input name="l" value="${esc(x.name)}"></div>`, { foot: "Le montant change pour tous les mois." })
    + `<div class="section" style="display:flex;flex-direction:column;gap:10px"><button class="btn tinted" data-a="sIncSkip" data-id="${x.id}">Pas ce mois-ci</button><button class="btn danger" data-a="sIncDel" data-id="${x.id}">Ne revient plus</button></div>`, {
    done: () => {
      const a = Math.abs(num(sheetVal("a", sh)));
      if (!a) { toast("Indique un montant"); return false; }
      Object.assign(x, { amount: a, name: sheetVal("l", sh) || x.name }); commit("Modifiée");
    },
  });
};
A.sIncSkip = (d) => { const o = sm(ui.sMonth || curMonth()); o.incOff = [...(o.incOff || []), d.id]; closeAll(); commit("Pas comptée ce mois-ci"); };
A.sIncOn = (d) => { const o = sm(ui.sMonth || curMonth()); o.incOff = (o.incOff || []).filter((y) => y !== d.id); commit("Remise ce mois-ci"); };
A.sIncDel = (d) => {
  // elle s'arrête à partir de ce mois-ci : les mois d'avant gardent leur montant
  const m = ui.sMonth || curMonth(), sp = M.simpleState(S), x = sp.incomes.find((y) => y.id === d.id);
  sp.incomes = sp.incomes.filter((y) => y.id !== d.id);
  for (let pm = x.from || m; pm < m; pm = shiftMonth(pm, 1)) { const o = sm(pm); o.inc = [...(o.inc || []), { id: uid(), l: x.name, a: x.amount }]; }
  closeAll(); commit("Ne revient plus");
};
A.sLineDel = (d) => { const o = sm(ui.sMonth || curMonth()); o[d.k] = (o[d.k] || []).filter((y) => y.id !== d.id); closeAll(); commit("Supprimé"); };

function screenCharges() {
  const sp = M.simpleState(S), tot = M.chargesTotal(S);
  let h = titlebar("Charges fixes", { acts: plusBtn("charge", "Ajouter une charge") + avatarBtn() });
  h += `<div class="sum"><div class="lbl">Chaque mois</div><div class="big">${eur0(tot)}</div><div class="per">${sp.salary ? `${Math.round((tot / sp.salary) * 100)} % de ton salaire fixe` : ""}</div></div>`;
  const list = [...sp.charges].sort((a, b) => M.chargeMonthly(b) - M.chargeMonthly(a));
  h += list.length ? section("", list.map((c) => `<button class="row" data-a="charge" data-id="${c.id}"><div class="main"><div class="t">${esc(c.name)}</div>${c.per === "an" ? `<div class="s">${eur(c.amount)} par an</div>` : ""}</div><div class="v">${eur(M.chargeMonthly(c))}</div>${chev}</button>`).join("")
    + `<button class="row" data-a="charge"><div class="main" style="color:var(--accent)">Ajouter une charge</div></button>`,
  { foot: "Loyer, crédit, box, assurances… Une charge payée une fois par an compte pour 1/12 chaque mois." })
    : `<div class="section"><button class="btn" data-a="charge">Ajouter une charge</button></div>`;
  return h;
}
A.excSheet = () => {
  const tr = M.trends(S, todayStr(), ui.trN || 6);
  const row = (t, btn) => `<div class="mini" style="padding:8px 0"><span class="n" data-a="tx" data-id="${t.id}" role="button">${esc(prettyLabel(t.l))} <span>· ${fmtDate(t.d)}</span></span><span class="a">${signedEur(t.a, 0)}</span>${btn ? `<button class="chip" style="margin-left:6px" data-a="setExc" data-id="${t.id}">À part</button>` : ""}</div>`;
  openSheet("Mis à part", (tr.excTx.length ? section("Pas dans les dépenses de vie", `<div style="padding:4px 16px">${tr.excTx.map((t) => row(t)).join("")}</div>`, { foot: "Notaire, travaux… Pour en remettre une, change sa catégorie." }) : "")
    + (tr.bigTx.length ? section("Grosses dépenses", `<div style="padding:4px 16px">${tr.bigTx.map((t) => row(t, true)).join("")}</div>`, { foot: "Un achat ponctuel ? « À part » le sort des moyennes." }) : ""));
};
A.charge = (d) => {
  const sp = M.simpleState(S), c = d.id ? sp.charges.find((x) => x.id === d.id) : null;
  const sh = openSheet(c ? c.name : "Nouvelle charge", amountField(c ? String(c.amount).replace(".", ",") : "")
    + section("", `<div class="field"><label>Nom</label><input name="l" value="${esc(c ? c.name : "")}" placeholder="Ex. Loyer"></div>
      <label class="row"><div class="main"><div class="t">Payée une fois par an</div><div class="s">Taxe foncière, assurance annuelle…</div></div><span class="switch"><input type="checkbox" name="an" ${c && c.per === "an" ? "checked" : ""}><i></i></span></label>`)
    + (c ? `<div class="section"><button class="btn danger" data-a="chargeDel" data-id="${c.id}">Supprimer</button></div>` : ""), {
    doneLabel: c ? "OK" : "Ajouter",
    done: () => {
      const amount = Math.abs(num(sheetVal("a", sh))), name = sheetVal("l", sh);
      if (!amount || !name) { toast(!name ? "Donne un nom" : "Indique un montant"); return false; }
      const per = sh.querySelector('[name="an"]').checked ? "an" : "mois";
      if (c) Object.assign(c, { amount, name, per }); else sp.charges.push({ id: uid(), name, amount, per });
      commit(c ? "Modifié" : "Ajoutée");
    },
  });
};
A.chargeDel = (d) => { const sp = M.simpleState(S); sp.charges = sp.charges.filter((x) => x.id !== d.id); closeAll(); commit("Supprimée"); };
A.redoSetup = () => { M.simpleState(S).setup = false; ui.setup = 1; ui.page = null; render(); };

A.jointAdd = (d) => jointSheet(d.k);
A.jointEdit = (d) => { const t = S.tx.find((x) => x.id === d.id); if (t) jointSheet(null, t); };
A.jointDel = (d) => { S.tx = S.tx.filter((x) => x.id !== d.id); closeAll(); commit("Supprimé"); };
// Apparence : réglage propre à ce téléphone (pas une donnée de compte)
A.setTheme = (d) => { try { localStorage.setItem("carnet-theme", d.k); } catch {} applyTheme(); render(); };
applyTheme();

// ------------------------------------------------------------------ copie en ligne (chiffrée, GitHub privé)
const cloudPayload = () => ({ state: S, theme: theme() });
function cloudSection() {
  const c = Cloud.config();
  if (!Cloud.enabled()) return section("Copie en ligne", `<button class="row" data-a="cloudSetup"><div class="main"><div class="t">Activer la copie automatique</div><div class="s">Tout est recopié, chiffré, après chaque changement</div></div>${chev}</button>`,
    { foot: "Sans elle, si l’app est supprimée de l’écran d’accueil, tout est perdu." });
  const st = c.err ? `<span class="bad">${esc(c.err)}</span>` : c.last ? `Dernière copie ${relTime(c.last)}` : "Pas encore de copie";
  return section("Copie en ligne", `<div class="row"><div class="main"><div class="t">Copie automatique activée</div><div class="s">${st}</div></div>${icon("check", 20, 2.6, GREEN)}</div>
    <button class="row" data-a="cloudNow"><div class="main" style="color:var(--accent)">Copier maintenant</div></button>
    <button class="row" data-a="cloudSetup"><div class="main">Changer le jeton ou le mot de passe</div>${chev}</button>`,
    { foot: "Chiffrée avec ton mot de passe dans ton dépôt GitHub privé « carnet-donnees ». Garde le jeton et le mot de passe dans Notes : ils servent à tout récupérer." });
}
function relTime(t) { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "à l’instant" : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `le ${fmtDate(new Date(t).toISOString().slice(0, 10))}`; }
function cloudFields(c = {}) {
  return section("", `<div class="field"><label>Jeton GitHub</label><input name="ctoken" value="${esc(c.token || "")}" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
    <div class="field"><label>Mot de passe</label><input name="cpass" type="password" value="${esc(c.pass || "")}" placeholder="le même pour vous deux" autocomplete="off"></div>`);
}
A.cloudSetup = () => {
  const sh = openSheet("Copie en ligne", cloudFields(Cloud.config() || {}) + `<p class="foot" style="margin:0 20px 16px">Le jeton te donne accès au dépôt privé, le mot de passe chiffre tout (personne d’autre ne peut lire, même GitHub). Note les deux dans Notes ou Mots de passe.</p>`, {
    doneLabel: "Activer",
    done: async () => {
      const token = sheetVal("ctoken", sh).trim(), pass = sheetVal("cpass", sh);
      if (!token || pass.length < 4) { toast("Jeton et mot de passe (4 caractères min.) nécessaires"); return false; }
      Cloud.setConfig({ token, pass });
      toast("Copie en cours…"); await Cloud.sendNow(); const c = Cloud.config();
      if (c && c.err) { toast(c.err); } else toast("Copie en ligne faite");
      render(); syncJoint();
    },
  });
};
A.jointBudgetEdit = () => {
  const sh = openSheet("Budget courses", section("", `<div class="field"><label>Par mois</label><input name="jb" inputmode="decimal" value="${String(S.joint.budget || "").replace(".", ",")}"><span class="muted">€</span></div>`), {
    done: () => { S.joint.budget = Math.abs(num(sheetVal("jb", sh))) || 0; commit("Budget enregistré"); },
  });
};
A.cloudNow = async () => { toast("Copie en cours…"); await Cloud.sendNow(); const c = Cloud.config(); toast(c && c.err ? c.err : "Copie en ligne faite"); render(); };
A.cloudRestore = () => {
  const c = Cloud.config() || {};
  const sh = openSheet("Récupérer mes données", section("", `<div class="seg" style="margin:10px 12px">${Object.entries(PROFILES).map(([k, p], i) => `<button type="button" data-who="${k}" class="${(S.profile ? S.profile === k : i === 0) ? "on" : ""}">${esc(p.name)}</button>`).join("")}</div>`) + cloudFields(c), {
    doneLabel: "Récupérer",
    done: async () => {
      const token = sheetVal("ctoken", sh).trim(), pass = sheetVal("cpass", sh), who = sh.querySelector("[data-who].on").dataset.who;
      try {
        toast("Lecture de la copie…");
        const p = await Cloud.pull(who, token, pass);
        Cloud.setConfig({ ...(Cloud.config() || {}), token, pass });
        if (p.theme) { try { localStorage.setItem("carnet-theme", p.theme); } catch {} applyTheme(); }
        S = migrate(Store.upgrade(p.state)); await Store.save(S, true); closeAll(); render(); toast("Tout est revenu");
      } catch (e) { toast(e.message); return false; }
    },
  });
  sh.addEventListener("click", (e) => { const b = e.target.closest("[data-who]"); if (!b) return; sh.querySelectorAll("[data-who]").forEach((x) => x.classList.toggle("on", x === b)); });
};
Cloud.watch(() => S && S.profile, cloudPayload);
Store.setOnSaved(() => { Cloud.schedule(); clearTimeout(jsync.timer); jsync.timer = setTimeout(syncJoint, 3000); });

// ---- compte joint partagé : le même sur les deux téléphones (fichier commun joint.json, chiffré)
const jsync = { at: 0, err: "", busy: false, timer: null };
const jointPart = () => { const acc = JS.jointAccount(S); return JSON.stringify([S.jsync || null, S.joint, acc, acc ? S.tx.filter((t) => t.acc === acc.id) : []]); };
async function syncJoint() {
  if (!S || !S.profile || !S.features.joint || !Cloud.enabled() || jsync.busy) return;
  if (topSheet()) { clearTimeout(jsync.timer); jsync.timer = setTimeout(syncJoint, 5000); return; } // une fenêtre est ouverte : on attend
  jsync.busy = true;
  const before = jointPart();
  let shown = false;
  try {
    await Cloud.syncShared("joint", (remote) => {
      if (topSheet()) return null;
      const doc = JS.merge(JS.prepare(S), remote);
      if (JS.apply(S, doc)) shown = true;
      return JS.same(doc, remote) ? null : doc;
    });
    jsync.at = Date.now(); jsync.err = "";
  } catch (e) { jsync.err = e.message || "Pas de réseau"; }
  finally { jsync.busy = false; }
  if (jointPart() !== before) Store.save(S);
  if (ui.tab === "joint" && !ui.page && !topSheet() && (shown || ui.jStatus !== jsync.err)) { ui.jStatus = jsync.err; rerender(); }
}
setInterval(() => { if (document.visibilityState === "visible") syncJoint(); }, 30000);
addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(syncJoint, 500); });

// ------------------------------------------------------------------ erreurs inattendues
function showError(err) {
  const msg = (err && (err.message || err.reason?.message || err.reason)) || String(err);
  if (/ResizeObserver|Script error/.test(msg)) return;
  openSheet("Oups, un problème", section("", `<div class="row" style="user-select:text;-webkit-user-select:text">${esc(String(msg).slice(0, 400))}</div>`,
    { foot: `Fais une capture de cet écran et envoie-la à Claude. · ${APP_NAME} ${VERSION}` }));
}
addEventListener("error", (e) => showError(e.error || e.message));
addEventListener("unhandledrejection", (e) => showError(e.reason));

// ------------------------------------------------------------------ tirer pour recharger
// Une app web installée sur l'iPhone ne recharge pas quand on tire vers le bas : on le fait nous-mêmes.
(() => {
  const PULL = 70;
  let y0 = null, dy = 0, busy = false;
  const ind = document.createElement("div");
  ind.className = "ptr glass"; ind.setAttribute("aria-hidden", "true"); ind.innerHTML = icon("sync", 20, 2.2);
  document.body.appendChild(ind);
  const set = (d) => { ind.style.transform = `translate(-50%, ${Math.min(d, PULL + 20) - 60}px) rotate(${d * 3}deg)`; ind.style.opacity = Math.min(1, d / PULL); ind.classList.toggle("ready", d >= PULL); };
  addEventListener("touchstart", (e) => {
    if (busy || window.scrollY > 0 || document.querySelector(".sheet") || e.touches.length > 1) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0; ind.style.transition = "none";
  }, { passive: true });
  addEventListener("touchmove", (e) => {
    if (y0 == null) return;
    dy = (e.touches[0].clientY - y0) * 0.5;
    if (dy <= 0 || window.scrollY > 0) { set(0); return; }
    set(dy);
  }, { passive: true });
  addEventListener("touchend", async () => {
    if (y0 == null) return;
    y0 = null; ind.style.transition = "";
    if (dy < PULL) { set(0); return; }
    busy = true; ind.classList.add("spin"); ind.style.transform = "translate(-50%, 16px)"; ind.style.opacity = 1;
    try { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); } catch {}
    await Store.flush();
    setTimeout(() => location.reload(), 350);
  });
})();

// ------------------------------------------------------------------ démarrage
/** Données d'une version précédente : icônes des catégories, nouvelles catégories, nouveaux réglages. */
function migrate(s) {
  const defs = defaultCategories();
  for (const c of s.categories) { const d = defs.find((x) => x.id === c.id); if (!c.icon) c.icon = d ? d.icon : "dots"; if (d && c.id === "revenus" && c.name === "Revenus") c.name = d.name; }
  for (const d of defs) if (!s.categories.some((c) => c.id === d.id)) s.categories.splice(Math.max(0, s.categories.length - 1), 0, d);
  const pos = (c) => { const i = defs.findIndex((d) => d.id === c.id); return i < 0 ? defs.length - 1.5 : i; };
  s.categories.sort((a, b) => pos(a) - pos(b)); // catégories maison gardées juste avant « Non classé »
  if (!s.mig017) {
    // 0.17 : nouvelles catégories → on ajoute leurs mots-clés et on range ce qui était « Non classé »
    const have = new Set(s.rules.map((r) => r.kw));
    const add = (c) => ruleKw[c].filter((k) => !have.has(k)).map((kw) => ({ kw, cat: c }));
    s.rules = [...add("change"), ...s.rules, ...NEW_CATS_017.filter((c) => c !== "change").flatMap(add)];
    const chgState = { rules: ruleKw.change.map((kw) => ({ kw, cat: "change" })), categories: [{ id: "change" }] };
    for (const t of s.tx || []) {
      if (t.m) continue;
      if (M.categorize(chgState, t.l, t.a) === "change") t.c = "change";
      else if (t.c === "autre") t.c = M.categorize(s, t.l, t.a);
    }
    s.mig017 = 1;
  }
  if (!s.mig020) {
    // 0.20 : virements vers les Pockets / l'épargne Revolut, recharges → plus comptés comme dépenses
    const have = new Set(s.rules.map((r) => r.kw));
    s.rules = [...MOVE_RULES.filter(([kw]) => !have.has(kw)).map(([kw, cat]) => ({ kw, cat })), ...s.rules];
    for (const r of defaultRules()) if (!have.has(r.kw) && !MOVE_RULES.some(([k]) => k === r.kw)) { s.rules.push(r); have.add(r.kw); }
    const st = { rules: MOVE_RULES.map(([kw, cat]) => ({ kw, cat })), categories: s.categories };
    for (const t of s.tx || []) {
      if (t.m) continue;
      const c = M.categorize(st, t.l, t.a);
      if (c !== "autre" && c !== "revenus") t.c = c;
      else if (t.c === "autre" || t.c === "revenus") t.c = M.categorize(s, t.l, t.a);
    }
    s.mig020 = 1;
  }
  if (!s.mig021) {
    // 0.22 : catégories Virements et Wero
    const have = new Set(s.rules.map((r) => r.kw));
    const nr = (c) => ruleKw[c].filter((k) => !have.has(k)).map((kw) => ({ kw, cat: c }));
    s.rules = [...nr("wero"), ...MOVE_RULES.filter(([kw]) => !have.has(kw)).map(([kw, cat]) => ({ kw, cat })), ...s.rules, ...nr("virements")];
    const ids = new Set(s.categories.map((c) => c.id));
    for (const t of s.tx || []) {
      if (t.m || !["autre", "revenus"].includes(t.c)) continue;
      const c = M.categorize(s, t.l, t.a);
      if (ids.has(c) && ["wero", "virements", "interne"].includes(c)) t.c = c;
    }
    s.mig021 = 1;
  }
  if (!s.mig023) {
    // 0.24 : mes virements / Wero à moi-même = transferts, jamais des paiements
    for (const t of s.tx || []) {
      if (t.m && !["wero", "virements", "autre", "revenus"].includes(t.c)) continue;
      const c = M.selfTransfer(s, t.l, t.a);
      if (c && t.c !== c && t.c !== "interne") t.c = c;
    }
    s.mig023 = 1;
  }
  if (!s.mig025) {
    // 0.26 : les poches pour des dépenses à venir (taxe foncière, copro…) ne sont pas des économies
    for (const a of s.accounts || []) if (a.type === "livret" && /taxe|copro|frais|imp[oô]t/i.test(a.name)) a.hidden = true;
    s.mig025 = 1;
  }
  if (!s.mig031) {
    // 0.32 : notaire, travaux… = « Exceptionnel », sorti des dépenses de vie
    const have = new Set(s.rules.map((r) => r.kw));
    s.rules = [...ruleKw.exceptionnel.filter((k) => !have.has(k)).map((kw) => ({ kw, cat: "exceptionnel" })), ...s.rules];
    const st = { rules: ruleKw.exceptionnel.map((kw) => ({ kw, cat: "exceptionnel" })), categories: [{ id: "exceptionnel" }] };
    for (const t of s.tx || []) if (!t.m && M.categorize(st, t.l, t.a) === "exceptionnel") t.c = "exceptionnel";
    for (const t of s.tx || []) if (!t.m && t.c === "exceptionnel" && t.a > -100) t.c = M.categorize(s, t.l, t.a);
    s.mig031 = 1;
  }
  if (!s.mig038) {
    // 0.39 : prime reçue en décembre = prime de novembre
    const mo = (s.simple && s.simple.months) || {};
    for (const p of s.primes || []) if (!p.paid && mo[p.month] && mo[p.month].primeBrut === p.brut) { p.paid = p.month; p.month = shiftMonth(p.month, -1); }
    s.mig038 = 1;
  }
  if (!s.mig042) {
    // 0.43 : primes saisies au mois où elles sont reçues → rangées au mois d'avant (celui où elles sont gagnées)
    const sp = M.simpleState(s);
    for (const p of s.primes || []) {
      if (!p.paid) { p.paid = p.month; p.month = shiftMonth(p.month, -1); }
      const o = (sp.months[p.paid] = sp.months[p.paid] || {});
      if (o.prime == null) { o.prime = p.net; o.primeBrut = p.brut; }
    }
    (s.primes || []).sort((u, v) => (u.month < v.month ? 1 : -1));
    s.mig042 = 1;
  }
  if (!s.mig047) {
    // 0.47 : l'argent qui passe en dollars (change, poche USD) n'est pas une dépense
    const add = [["A PARTIR DE USD", "change"], ["USD FLEXIBLE", "epargne"], ["TO USD", "change"], ["VERS USD", "change"]];
    const have = new Set(s.rules.map((r) => r.kw));
    s.rules = [...add.filter(([kw]) => !have.has(kw)).map(([kw, cat]) => ({ kw, cat })), ...s.rules];
    const st = { rules: add.map(([kw, cat]) => ({ kw, cat })), categories: s.categories };
    for (const t of s.tx || []) { if (t.m) continue; const c = M.categorize(st, t.l, t.a); if (add.some(([, k]) => k === c) && c !== t.c) t.c = c; }
    s.mig047 = 1;
  }
  if (!s.mig072) {
    // 0.72 : couleurs adoucies pour aller avec le pétrole du logo
    const CM = {"#2DB24F":"#3A9D6E","#1F9D45":"#2F9468","#34D35E":"#52C08E","#34C759":"#3A9D6E","#9BC53D":"#8DB35A","#4E7A5E":"#4E7A64","#1A9BD8":"#3C8DB5","#0A7AFF":"#12808E","#64C8F5":"#7DB8CF","#5AC8C0":"#5FB3AC","#00A89D":"#2A9D94","#2FA39A":"#3A9A8F","#1E4E8C":"#2F5577","#34407A":"#3B4F72","#5E6AD2":"#5B6C9A","#5856D6":"#6A6FA8","#A84FE0":"#8A6BB0","#8E6CEF":"#8A78C2","#7D5BA6":"#7A6496","#E5487F":"#C46A7E","#F2386B":"#C9636F","#FF2D55":"#C85868","#E8423A":"#C9553F","#E5322D":"#C94A3C","#FF5A50":"#E06D5C","#FF3B30":"#C94A3C","#FF7A5C":"#D9826A","#F08C00":"#D08A3E","#E26A00":"#C9772E","#FFA733":"#E4A15C","#D99A00":"#C99A3E","#FFCC00":"#D9B44A","#B07A45":"#A97A52"};
    const walk = (o) => { if (!o || typeof o !== "object") return; for (const k of Object.keys(o)) { const v = o[k]; if (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) && CM[v.toUpperCase()]) o[k] = CM[v.toUpperCase()]; else if (typeof v === "object" && k !== "tx") walk(v); } };
    walk(s.categories); walk(s.accounts); walk(s.simple); walk(s.charges); walk(s.goals);
    s.mig072 = 1;
  }
  if (!s.mig078) {
    // 0.78 : budget courses du joint à 300 € (150 était la valeur de départ, pas un choix)
    if (s.joint && Number(s.joint.budget) === 150) s.joint.budget = 300;
    s.mig078 = 1;
  }
  if (!s.mig075) {
    // 0.75 : le pétrole un peu plus vif (couleur Épargne enregistrée)
    for (const c of s.categories || []) if (/^#12808E$/i.test(c.color || "")) c.color = "#0990A1";
    s.mig075 = 1;
  }
  if (!s.mig073) {
    // 0.74 : mêmes tons, un peu plus vifs
    const CM = {"#3A9D6E":"#33A46E","#2F9468":"#289B69","#52C08E":"#4AC88F","#8DB35A":"#8EBA53","#4E7A64":"#4A7E64","#3C8DB5":"#3490BD","#7DB8CF":"#77BBD5","#5FB3AC":"#58BAB1","#2A9D94":"#22A59B","#3A9A8F":"#33A194","#2F5577":"#2A557C","#3B4F72":"#374E76","#5B6C9A":"#5569A0","#6A6FA8":"#656AAD","#8A6BB0":"#8965B6","#8A78C2":"#8772C8","#7A6496":"#795F9B","#C46A7E":"#CB637A","#C9636F":"#D05C69","#C85868":"#D05062","#C9553F":"#D24F36","#C94A3C":"#D34232","#E06D5C":"#E96753","#D9826A":"#E07E63","#D08A3E":"#DA8A34","#C9772E":"#D37624","#E4A15C":"#EDA153","#C99A3E":"#D29D35","#D9B44A":"#E2B941","#A97A52":"#B0794B"};
    const walk = (o) => { if (!o || typeof o !== "object") return; for (const k of Object.keys(o)) { const v = o[k]; if (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) && CM[v.toUpperCase()]) o[k] = CM[v.toUpperCase()]; else if (typeof v === "object" && k !== "tx") walk(v); } };
    walk(s.categories); walk(s.accounts); walk(s.simple); walk(s.charges); walk(s.goals);
    s.mig073 = 1;
  }
  if (!s.mig053) {
    // 0.53 : CAF (prime d'activité) versée par trimestre depuis novembre 2026 → à redemander en février, mai, août…
    const sp = M.simpleState(s);
    if (!sp.cafStart) sp.cafStart = "2026-11";
    s.mig053 = 1;
  }
  if (!s.mig052) {
    // 0.52 : les changes en dollars restent hors dépenses, même classés à la main
    for (const t of s.tx || []) if (M.FX_RX.test(norm(t.l)) && t.c !== "change") t.c = "change";
    s.mig052 = 1;
  }
  s.mode = "simple"; // 0.54 : le mode complet n'existe plus // 0.34 : l'app passe en mode simple (le mode complet reste dans Réglages)
  if (s.profile) s.features = { ...PROFILES[s.profile].features, ...s.features, primes: PROFILES[s.profile].features.primes, invest: PROFILES[s.profile].features.invest };
  return s;
}
const hadController = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
/** Cours des actions : mis à jour tout seuls, une fois par jour, à l'ouverture de l'app (sans rien afficher). */
async function autoQuotes() {
  const ps = (S.positions || []).filter((p) => p.symbol);
  if (!S.priceApi.key || !ps.length || Date.now() - (S.quotesAt || 0) < 15 * 60000 || !navigator.onLine || quotesRun) return;
  const r = await refreshQuotes(ps);
  if (r.ok && !r.err) S.quotesAt = Date.now(); // à jour : prochain essai dans 15 min (sinon à la prochaine ouverture)
  if (r.ok || r.err) commit();
}
/** Met à jour les cours, une ligne après l'autre (l'offre gratuite limite à 8 demandes par minute). */
let quotesRun = null; // mise à jour en cours (une seule à la fois)
function refreshQuotes(ps) {
  if (quotesRun) return quotesRun;
  quotesRun = (async () => {
    let ok = 0, err = 0, last = "";
    for (const p of ps) {
      try { await updateQuote(p); ok++; } catch (e) { err++; last = e.message; if (/Trop de demandes|Clé Twelve|Pas de réseau/.test(last)) break; }
      await new Promise((res) => setTimeout(res, 400));
    }
    return { ok, err, last };
  })().finally(() => { quotesRun = null; });
  return quotesRun;
}
A.quotesNow = async (d) => {
  const ps = S.positions.filter((p) => p.symbol && (!d.id || p.acc === d.id));
  if (!S.priceApi.key) { toast("Ajoute d’abord ta clé Twelve Data dans Réglages"); return; }
  if (!ps.length) { toast("Aucune ligne avec un symbole"); return; }
  toast("Mise à jour des cours…");
  if (quotesRun) await quotesRun.catch(() => {});
  const r = await refreshQuotes(ps);
  if (r.ok && !r.err) S.quotesAt = Date.now();
  closeAll(); commit(r.err ? (r.ok ? `${r.ok} cours à jour · ${r.err} en erreur` : r.last) : "Cours à jour");
  setTimeout(() => accountSheet(S.accounts.find((a) => a.id === d.id)), 350);
};
(async () => {
  S = migrate(await Store.load());
  render();
  setTimeout(syncJoint, 1200);
  setTimeout(autoQuotes, 1500);
  addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(autoQuotes, 800); });
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    const reg = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => null);
    const check = () => reg && reg.update().catch(() => {});
    check();
    addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
    // une nouvelle version vient de s'installer : on recharge une fois (sauf si une fenêtre est ouverte)
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", async () => {
      if (reloaded || !hadController) return;
      reloaded = true; await Store.flush();
      if (!topSheet()) location.reload(); else { updateReady = true; toast("Mise à jour à la fermeture"); }
    });
  }
})();

window.__app = { get state() { return S; }, render, A };
