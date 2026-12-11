// Copie automatique en ligne, chiffrée, dans un dépôt GitHub privé.
// Le contenu est chiffré dans le téléphone (AES-GCM, clé tirée du mot de passe) : GitHub ne voit qu'un bloc illisible.
// Le jeton et le mot de passe restent dans ce téléphone (localStorage) : à garder aussi dans Notes / Mots de passe.

const REPO = "KellerEmerick/carnet-donnees";
const API = "https://api.github.com/repos/" + REPO + "/contents/";
const CFG = "carnet-cloud";

export function config() { try { return JSON.parse(localStorage.getItem(CFG) || "null"); } catch { return null; } }
export function setConfig(c) { if (c) localStorage.setItem(CFG, JSON.stringify(c)); else localStorage.removeItem(CFG); }
export const enabled = () => { const c = config(); return !!(c && c.token && c.pass); };

const b64 = (buf) => { let s = ""; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const utf8b64 = (s) => b64(new TextEncoder().encode(s));

const keys = new Map();
function key(pass, salt) {
  const k = pass + "|" + b64(salt);
  if (!keys.has(k)) keys.set(k, deriveKey(pass, salt));
  return keys.get(k);
}
async function deriveKey(pass, salt) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
let sessionSalt = null; // un sel par ouverture de l'app : la clé n'est calculée qu'une fois
export async function encrypt(obj, pass) {
  const salt = sessionSalt || (sessionSalt = crypto.getRandomValues(new Uint8Array(16))), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(pass, salt), new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({ app: "carnet", v: 1, at: new Date().toISOString(), salt: b64(salt), iv: b64(iv), data: b64(data) });
}
export async function decrypt(text, pass) {
  const j = JSON.parse(text);
  if (!j || j.app !== "carnet" || !j.data) throw new Error("Ce n’est pas une copie de Carnet.");
  try {
    const out = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(j.iv) }, await key(pass, unb64(j.salt)), unb64(j.data));
    return JSON.parse(new TextDecoder().decode(out));
  } catch { throw new Error("Mot de passe incorrect."); }
}

async function gh(path, opts = {}, token) {
  const r = await fetch(API + path, { ...opts, cache: "no-store", headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", ...(opts.headers || {}) } });
  if (r.status === 404) return null;
  if (r.status === 401 || r.status === 403) throw new Error("Jeton GitHub refusé (expiré ou sans accès au dépôt carnet-donnees).");
  if (!r.ok) { const e = new Error("GitHub ne répond pas (" + r.status + ")."); e.status = r.status; throw e; }
  return r.json();
}

/** Envoie la copie chiffrée (un fichier par personne : emerick.json, anais.json). */
export async function push(name, payload) {
  const c = config(); if (!c || !c.token || !c.pass) return;
  const file = name + ".json";
  const cur = await gh(file, {}, c.token);
  const body = { message: "copie " + new Date().toISOString().slice(0, 16), content: utf8b64(await encrypt(payload, c.pass)) };
  if (cur && cur.sha) body.sha = cur.sha;
  await gh(file, { method: "PUT", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }, c.token);
  c.last = Date.now(); delete c.err; setConfig(c);
}

/** Lit la copie en ligne d'une personne. */
export async function pull(name, token, pass) {
  const f = await gh(name + ".json", {}, token);
  if (!f) throw new Error("Aucune copie en ligne pour l’instant.");
  const txt = new TextDecoder().decode(unb64(f.content.replace(/\s/g, "")));
  return decrypt(txt, pass);
}

/**
 * Fichier partagé entre les deux téléphones (joint.json) : lit la version en ligne, fusionne, réécrit si besoin.
 * fuse(enLigne | null) renvoie la version à écrire, ou null s'il n'y a rien à changer en ligne.
 * Si l'autre téléphone a écrit entre-temps, on relit et on refusionne.
 */
export async function syncShared(name, fuse) {
  const c = config(); if (!c || !c.token || !c.pass) return false;
  const file = name + ".json";
  for (let i = 0; i < 4; i++) {
    const f = await gh(file, {}, c.token);
    const remote = f ? await decrypt(new TextDecoder().decode(unb64(f.content.replace(/\s/g, ""))), c.pass) : null;
    const out = fuse(remote);
    if (!out) return true;
    const body = { message: "joint " + new Date().toISOString().slice(0, 16), content: utf8b64(await encrypt(out, c.pass)) };
    if (f && f.sha) body.sha = f.sha;
    try { await gh(file, { method: "PUT", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }, c.token); return true; }
    catch (e) { if (e.status !== 409 && e.status !== 422) throw e; }
  }
  throw new Error("Le joint n’a pas pu être mis à jour, réessaie.");
}

// envoi groupé : au plus une fois toutes les 20 s, et tout de suite quand l'app passe en arrière-plan
let timer = null, getPayload = null, who = null, busy = false;
export function watch(nameFn, payloadFn) { who = nameFn; getPayload = payloadFn; }
export function schedule() {
  if (!enabled() || !getPayload) return;
  clearTimeout(timer); timer = setTimeout(sendNow, 20000);
}
export async function sendNow() {
  clearTimeout(timer);
  const name = who && who();
  if (!enabled() || !getPayload || !name || busy) return;
  busy = true;
  try { await push(name, getPayload()); } catch (e) { const c = config(); if (c) { c.err = e.message; setConfig(c); } }
  finally { busy = false; }
}
if (typeof addEventListener === "function") addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && timer) sendNow(); });
