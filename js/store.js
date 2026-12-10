// Enregistrement dans le téléphone (IndexedDB), copies de secours quotidiennes, export / restauration.
import { emptyState } from "./defaults.js";
import { todayStr } from "./util.js";

const DB = "comptes", STORE = "kv", KEEP = 14;

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), s = t.objectStore(STORE);
    const out = fn(s);
    t.oncomplete = () => res(out && "result" in out ? out.result : out);
    t.onerror = () => rej(t.error);
  });
}
const get = (k) => tx("readonly", (s) => s.get(k));
const put = (k, v) => tx("readwrite", (s) => s.put(v, k));
const del = (k) => tx("readwrite", (s) => s.delete(k));
const keys = () => tx("readonly", (s) => s.getAllKeys());

export async function load() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch {}
  const s = await get("state");
  return s ? upgrade(s) : emptyState();
}

/** Complète une sauvegarde ancienne avec les champs ajoutés depuis. */
export function upgrade(s) {
  const base = emptyState();
  for (const k of Object.keys(base)) if (s[k] === undefined) s[k] = base[k];
  return s;
}

let timer = null, onSaved = null;
/** Appelé après chaque enregistrement (copie en ligne). */
export const setOnSaved = (f) => { onSaved = f; };
export function save(state, now = false) {
  state.updated = Date.now();
  clearTimeout(timer);
  const run = async () => {
    await put("state", JSON.parse(JSON.stringify(state)));
    try { if (onSaved) onSaved(); } catch {}
    const k = "backup-" + todayStr();
    if (!(await get(k))) {
      await put(k, JSON.parse(JSON.stringify(state)));
      const old = (await keys()).filter((x) => String(x).startsWith("backup-")).sort().slice(0, -KEEP);
      for (const o of old) await del(o);
    }
  };
  pending = run;
  if (now) { pending = null; return run(); }
  timer = setTimeout(() => { pending = null; run(); }, 300);
}
let pending = null;
/** Enregistre tout de suite ce qui attend (avant un rechargement, quand l'app passe en arrière-plan). */
export function flush() { clearTimeout(timer); const r = pending; pending = null; return r ? r() : Promise.resolve(); }
if (typeof addEventListener === "function") {
  addEventListener("pagehide", () => flush());
  addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
}

export async function backups() {
  return (await keys()).filter((x) => String(x).startsWith("backup-")).sort().reverse();
}
export const readBackup = (k) => get(k);

export function exportFile(state) {
  const blob = new Blob([JSON.stringify({ app: "comptes", v: 1, at: new Date().toISOString(), state }, null, 1)], { type: "application/json" });
  return new File([blob], "comptes-sauvegarde-" + todayStr() + ".json", { type: "application/json" });
}

export function parseBackup(text) {
  const j = JSON.parse(text);
  const s = j && j.app === "comptes" ? j.state : null;
  if (!s || !Array.isArray(s.tx)) throw new Error("Ce fichier n’est pas une sauvegarde de l’app.");
  return upgrade(s);
}

export async function wipe() { for (const k of await keys()) await del(k); }
