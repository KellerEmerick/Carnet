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

// ---- Cours de bourse (Twelve Data, offre gratuite : une clé à créer sur leur site) ----
// Seul le symbole de l'action est envoyé, jamais tes montants ni ton nom.
const API = "https://api.twelvedata.com";

export async function searchSymbol(q, key) {
  const r = await fetch(API + "/symbol_search?outputsize=12&symbol=" + encodeURIComponent(q) + (key ? "&apikey=" + encodeURIComponent(key) : ""));
  const j = await r.json();
  if (!j.data) throw new Error(j.message || "Recherche impossible.");
  return j.data.map((x) => ({ symbol: x.symbol, name: x.instrument_name, exchange: x.exchange, mic: x.mic_code, currency: x.currency, country: x.country }));
}

/** Cours + devise de cotation (USD, CAD…). */
export async function fetchQuote(pos, key) {
  if (!key) throw new Error("Ajoute ta clé Twelve Data dans Réglages pour mettre les cours à jour.");
  const q = "symbol=" + encodeURIComponent(pos.symbol) + (pos.mic ? "&mic_code=" + encodeURIComponent(pos.mic) : "") + "&apikey=" + encodeURIComponent(key);
  try {
    const j = await (await fetch(API + "/quote?" + q)).json();
    const p = parseFloat(j.close);
    if (isFinite(p) && j.currency) return { price: p, currency: j.currency.toUpperCase() };
    if (isFinite(p)) return { price: p, currency: (await symbolCurrency(pos, key)) || (pos.cur || "").toUpperCase() };
  } catch {}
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
  if (key) {
    try {
      const j = await (await fetch(API + "/exchange_rate?symbol=" + encodeURIComponent(c + "/EUR") + "&apikey=" + encodeURIComponent(key))).json();
      const r = parseFloat(j.rate);
      if (isFinite(r) && r > 0) return r;
    } catch {}
  }
  const j = await (await fetch("https://api.frankfurter.app/latest?from=" + encodeURIComponent(c) + "&to=EUR")).json();
  const r = j && j.rates && parseFloat(j.rates.EUR);
  if (!isFinite(r) || r <= 0) throw new Error("Taux de change " + c + " → € introuvable.");
  return r;
}

export async function fetchPrice(pos, key) {
  if (!key) throw new Error("Ajoute ta clé Twelve Data dans Réglages pour mettre les cours à jour.");
  const q = "symbol=" + encodeURIComponent(pos.symbol) + (pos.mic ? "&mic_code=" + encodeURIComponent(pos.mic) : "") + "&apikey=" + encodeURIComponent(key);
  const r = await fetch(API + "/price?" + q);
  const j = await r.json();
  const p = parseFloat(j.price);
  if (!isFinite(p)) throw new Error(j.message || "Cours introuvable pour " + pos.symbol + ".");
  return p;
}
