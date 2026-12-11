// Paiements Apple Pay (fichier écrit par le raccourci) et cours de bourse.
import { norm } from "./util.js";
import { parseAmount, parseDate } from "./parse.js";

/**
 * Le raccourci « Paiement Apple Pay » ajoute une ligne par paiement dans iCloud Drive :
 *   2026-12-08 12:34;23,40;Carrefour City;Courses
 * (date ; montant ; commerçant ; catégorie choisie ou retenue)
 */
export function parseApplePay(text, categories) {
  const out = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const p = line.split(";");
    if (p.length < 3) continue;
    const d = parseDate(p[0]);
    const a = parseAmount(p[1]);
    const l = (p[2] || "").trim() || "Paiement Apple Pay";
    if (!d || isNaN(a) || !a) continue;
    const cn = norm(p[3] || "");
    const c = cn ? (categories.find((x) => norm(x.name) === cn || norm(x.name).startsWith(cn) || cn.startsWith(norm(x.name))) || {}).id : "";
    out.push({ key: norm(line), d, a: Math.abs(a), l, c: c || "" });
  }
  return out;
}

/** Message Twelve Data → phrase claire. */
export function quoteError(msg) {
  const m = String(msg || "");
  if (/api ?key|apikey|unauthor/i.test(m)) return "Clé Twelve Data refusée : vérifie-la dans Réglages.";
  if (/credits|limit|too many|minute/i.test(m)) return "Trop de demandes d’un coup (offre gratuite) : réessaie dans une minute.";
  if (/plan|grow|pro\b|upgrade|venture|enterprise/i.test(m)) return "Cette bourse n’est pas dans l’offre gratuite de Twelve Data : mets le cours à la main.";
  if (/not found|invalid|symbol|figi/i.test(m)) return "Symbole introuvable chez Twelve Data : vérifie-le.";
  if (/fetch|network|load failed/i.test(m)) return "Pas de réseau.";
  return m || "Cours introuvable.";
}

// ---- Cours de bourse (Twelve Data, offre gratuite : une clé à créer sur leur site) ----
// Seul le symbole de l'action est envoyé, jamais tes montants ni ton nom.
const API = "https://api.twelvedata.com";

export async function searchSymbol(q, key) {
  const r = await fetch(API + "/symbol_search?outputsize=30&show_plan=true&symbol=" + encodeURIComponent(q) + (key ? "&apikey=" + encodeURIComponent(key) : ""));
  const j = await r.json();
  if (!j.data) throw new Error(j.message || "Recherche impossible.");
  const out = j.data.map((x) => ({ symbol: x.symbol, name: x.instrument_name, exchange: x.exchange, mic: x.mic_code, currency: x.currency, country: x.country,
    free: !x.access || /basic/i.test(x.access.global || x.access.plan || "") }));
  // d'abord ce que l'offre gratuite donne, et la bourse principale (États-Unis) avant les cotations secondaires
  const rank = (x) => (x.free ? 0 : 10) + (/united states/i.test(x.country || "") && /NASDAQ|NYSE/i.test(x.exchange || "") ? 0 : 1);
  return out.map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([x]) => x);
}

/** Même action, sur une bourse que l'offre gratuite donne (ex. 4NVDA → NVDA sur le NASDAQ). */
export async function freeListing(pos, key) {
  const words = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !/^(INC|CORP|CORPORATION|SA|SE|AG|PLC|LTD|PBC|CO|THE|GROUP|HOLDING|HOLDINGS)$/.test(w));
  const base = pos.symbol.replace(/^\d+/, "").replace(/\..*$/, "");
  const tries = [...new Set([base, pos.name].filter(Boolean))];
  for (const q of tries) {
    let res = [];
    try { res = await searchSymbol(q, key); } catch { continue; }
    const want = words(pos.name);
    const hit = res.find((x) => x.free && (x.symbol === base || (want.length && want.every((w) => words(x.name).includes(w)))));
    if (hit) return hit;
  }
  return null;
}

/** Cours + devise de cotation (USD, CAD…). */
export async function fetchQuote(pos, key) {
  if (!key) throw new Error("Ajoute ta clé Twelve Data dans Réglages pour mettre les cours à jour.");
  const q = "symbol=" + encodeURIComponent(pos.symbol) + (pos.mic ? "&mic_code=" + encodeURIComponent(pos.mic) : "") + "&apikey=" + encodeURIComponent(key);
  // devise et bourse déjà connues : le dernier prix échangé suffit (le plus frais, 1 seule demande)
  if (pos.curOk && pos.cur) return { price: await fetchPrice(pos, key), currency: pos.cur.toUpperCase(), exchange: pos.exch || "" };
  let j;
  try { j = await (await fetch(API + "/quote?" + q)).json(); } catch (e) { throw new Error(quoteError(e.message)); }
  if (j.status === "error" || j.code) throw new Error(quoteError(j.message));
  if (j.currency) {
    // /quote donne la devise et la bourse ; le prix « en direct » vient de /price
    let price = NaN;
    try { price = await fetchPrice(pos, key); } catch {}
    if (!isFinite(price)) price = parseFloat(j.close);
    if (isFinite(price)) return { price, currency: j.currency.toUpperCase(), exchange: j.exchange || "", curOk: true };
  }
  const p = parseFloat(j.close);
  if (isFinite(p)) return { price: p, currency: (pos.cur || "").toUpperCase() };
  if (j.status === "error" || j.code) throw new Error(quoteError(j.message));
  const price = await fetchPrice(pos, key);
  return { price, currency: (await symbolCurrency(pos, key)) || (pos.cur || "").toUpperCase() };
}
/** Devise de cotation d'un symbole (ex. NVDA → USD), via la recherche Twelve Data. */
async function symbolCurrency(pos, key) {
  try {
    const res = await searchSymbol(pos.symbol, key);
    const same = res.filter((r) => (r.symbol || "").toUpperCase() === pos.symbol.toUpperCase());
    const r = same.find((x) => pos.mic && x.mic === pos.mic) || same[0];
    return r && r.currency ? r.currency.toUpperCase() : "";
  } catch { return ""; }
}

/** Combien vaut 1 unité de la devise en euros (Twelve Data, sinon taux BCE de Frankfurter). Seul le code devise est envoyé. */
export async function fxToEur(cur, key) {
  cur = (cur || "EUR").toUpperCase();
  if (cur === "EUR") return 1;
  if (cur === "GBX" || cur === "GBP") { const r = await fxToEur("GBP_", key); return cur === "GBX" ? r / 100 : r; }
  const c = cur.replace("_", "");
  try {
    const f = await (await fetch("https://api.frankfurter.app/latest?from=" + encodeURIComponent(c) + "&to=EUR")).json();
    const fr = f && f.rates && parseFloat(f.rates.EUR);
    if (isFinite(fr) && fr > 0) return fr;
  } catch {}
  if (key) {
    try {
      const j = await (await fetch(API + "/exchange_rate?symbol=" + encodeURIComponent(c + "/EUR") + "&apikey=" + encodeURIComponent(key))).json();
      const r = parseFloat(j.rate);
      if (isFinite(r) && r > 0) return r;
    } catch {}
  }
  throw new Error("Taux de change " + c + " → € introuvable.");
}

export async function fetchPrice(pos, key) {
  if (!key) throw new Error("Ajoute ta clé Twelve Data dans Réglages pour mettre les cours à jour.");
  const q = "symbol=" + encodeURIComponent(pos.symbol) + (pos.mic ? "&mic_code=" + encodeURIComponent(pos.mic) : "") + "&apikey=" + encodeURIComponent(key);
  let j;
  try { j = await (await fetch(API + "/price?" + q, { cache: "no-store" })).json(); } catch (e) { throw new Error(quoteError(e.message)); }
  const p = parseFloat(j.price);
  if (!isFinite(p)) throw new Error(quoteError(j.message) || "Cours introuvable pour " + pos.symbol + ".");
  return p;
}
