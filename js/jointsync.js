// Compte joint partagé : les deux téléphones gardent la même liste d'opérations, le même budget et le même solde.
// Le fichier commun (joint.json, chiffré) est fusionné opération par opération :
// - chaque opération garde l'heure de sa dernière modification (u) : la plus récente gagne ;
// - une suppression est notée (del) pour que l'autre téléphone la supprime aussi ;
// - un même relevé importé des deux côtés n'est gardé qu'une fois.
// Tout est calculé ici, sans réseau : cloud.js lit et écrit le fichier.
import { norm, uid } from "./util.js";

const DAY = 86400000;
const shared = (t) => { const { acc, u, ...rest } = t; return rest; };
const canon = (o) => o && typeof o === "object" ? (Array.isArray(o) ? "[" + o.map(canon).join(",") + "]" : "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + canon(o[k])).join(",") + "}") : JSON.stringify(o);
const hash = (t) => canon(shared(t));
const key = (t) => t.d + "|" + Number(t.a).toFixed(2) + "|" + norm(t.l);

export const jointAccount = (state) => state.accounts.find((a) => a.type === "joint" && !a.closed) || null;
const sync = (state) => (state.jsync = state.jsync || { h: {}, del: {}, b: null, bu: 0 });

/** Ce que ce téléphone a changé depuis la dernière synchro : heure de modif sur les opérations, suppressions, budget. */
export function prepare(state, now = Date.now()) {
  const s = sync(state), acc = jointAccount(state);
  const list = acc ? state.tx.filter((t) => t.acc === acc.id) : [];
  const ids = new Set(list.map((t) => t.id));
  for (const t of list) if (s.h[t.id] !== hash(t)) t.u = now;
  for (const id of Object.keys(s.h)) if (!ids.has(id)) s.del[id] = s.del[id] || now;
  const b = Number(state.joint.budget) || 0;
  if (s.b !== b) { s.b = b; s.bu = now; }
  return { v: 1, tx: list.map((t) => ({ ...shared(t), u: t.u || 0 })), del: { ...s.del }, budget: b, bu: s.bu || 0, anchor: acc && acc.anchor ? acc.anchor : null, match: acc ? [...(acc.match || [])].sort() : [] };
}

/** Fusion de deux versions (celle du téléphone et celle en ligne) : le même résultat des deux côtés. */
export function merge(a, b, now = Date.now()) {
  if (!b) b = { tx: [], del: {}, budget: a.budget, bu: 0, anchor: null };
  const del = {};
  for (const d of [a.del || {}, b.del || {}]) for (const [id, ts] of Object.entries(d)) if (now - ts < 120 * DAY) del[id] = Math.max(del[id] || 0, ts);
  const byId = new Map();
  const side = { a: new Set(), b: new Set() };
  for (const [name, doc] of [["a", a], ["b", b]]) for (const t of doc.tx || []) {
    side[name].add(t.id);
    const o = byId.get(t.id);
    if (!o || (t.u || 0) > (o.u || 0) || ((t.u || 0) === (o.u || 0) && hash(t) > hash(o))) byId.set(t.id, t);
  }
  let tx = [...byId.values()].filter((t) => !(del[t.id] && del[t.id] >= (t.u || 0)));
  // même relevé importé sur les deux téléphones : on garde autant d'exemplaires que le côté qui en a le plus
  const groups = {};
  for (const t of tx) if (t.src === "import") (groups[key(t)] = groups[key(t)] || []).push(t);
  const drop = new Set();
  for (const g of Object.values(groups)) {
    const n = Math.max(g.filter((t) => side.a.has(t.id)).length, g.filter((t) => side.b.has(t.id)).length);
    if (g.length > n) g.sort((x, y) => (x.id < y.id ? -1 : 1)).slice(n).forEach((t) => drop.add(t.id));
  }
  tx = tx.filter((t) => !drop.has(t.id)).sort((x, y) => (x.id < y.id ? -1 : 1));
  const newer = (x, y) => ((x && x.at) || 0) >= ((y && y.at) || 0) ? x : y;
  return {
    v: 1, tx, del,
    budget: (a.bu || 0) >= (b.bu || 0) ? a.budget : b.budget, bu: Math.max(a.bu || 0, b.bu || 0),
    anchor: newer(a.anchor, b.anchor) || null,
    match: [...new Set([...(a.match || []), ...(b.match || [])])].sort(),
  };
}

/** Deux versions identiques ? (évite d'écrire en ligne pour rien) */
export function same(x, y) {
  if (!x || !y) return false;
  const c = (d) => JSON.stringify([d.tx.map((t) => canon(t)), Object.entries(d.del || {}).sort(), d.budget, d.bu, d.anchor ? canon(d.anchor) : null, d.match || []]);
  return c(x) === c(y);
}

/** Met la version fusionnée dans ce téléphone. Renvoie vrai si l'affichage change. */
export function apply(state, doc) {
  const s = sync(state);
  let acc = jointAccount(state);
  const before = acc ? state.tx.filter((t) => t.acc === acc.id).map(hash).sort().join() + "|" + state.joint.budget + "|" + canon(acc.anchor || {}) : "";
  if (!acc && (doc.tx.length || doc.anchor)) {
    acc = { id: uid(), name: "Compte joint", type: "joint", bank: "", match: [], anchor: null };
    state.accounts.push(acc);
  }
  if (acc) {
    state.tx = state.tx.filter((t) => t.acc !== acc.id).concat(doc.tx.map((t) => ({ ...t, acc: acc.id })));
    if (doc.anchor) acc.anchor = doc.anchor;
    if (doc.match && doc.match.length) acc.match = [...new Set([...(acc.match || []), ...doc.match])];
  }
  state.joint.budget = doc.budget;
  s.h = Object.fromEntries(doc.tx.map((t) => [t.id, hash(t)]));
  s.del = { ...doc.del };
  s.b = Number(doc.budget) || 0; s.bu = doc.bu;
  const after = acc ? state.tx.filter((t) => t.acc === acc.id).map(hash).sort().join() + "|" + state.joint.budget + "|" + canon(acc.anchor || {}) : "";
  return before !== after;
}
