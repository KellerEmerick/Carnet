// Lecture des relevés : CSV, XLSX, tableaux HTML (faux .xls de certaines banques).
// Tout se passe dans le téléphone, rien n'est envoyé.

/** Renvoie [{name, rows}] : rows = tableau de lignes, chaque ligne = tableau de cellules (texte ou nombre). */
export async function readBankFile(buf, fileName = "relevé") {
  const b = new Uint8Array(buf);
  let sheets;
  if (b[0] === 0xD0 && b[1] === 0xCF) {
    throw new Error("Ce fichier est au vieux format Excel (.xls). Sur le site de la banque, choisis plutôt le format CSV ou Excel récent (.xlsx).");
  } else if (b[0] === 0x50 && b[1] === 0x4B) {
    sheets = await readXlsx(b);
  } else {
    const text = decodeText(b);
    if (/^\s*</.test(text)) {
      sheets = htmlTables(text).map((rows, i) => ({ name: "Tableau " + (i + 1), rows }));
      if (!sheets.length) throw new Error("Aucun tableau trouvé dans ce fichier.");
    } else {
      sheets = [{ name: fileName, rows: parseCsv(text) }];
    }
  }
  sheets = sheets.map((s) => ({
    name: s.name,
    rows: s.rows.map((r) => { r = r.map((c) => (typeof c === "string" ? c.trim() : c)); while (r.length && r[r.length - 1] === "") r.pop(); return r; })
      .filter((r) => r.some((c) => c !== "" && c != null)),
  }));
  if (!sheets.some((s) => s.rows.length)) throw new Error("Le fichier est vide.");
  return sheets;
}

function decodeText(b) {
  let t;
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder("utf-16le").decode(b.subarray(2));
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder("utf-16be").decode(b.subarray(2));
  if (b.length > 4 && b[1] === 0 && b[3] === 0) return new TextDecoder("utf-16le").decode(b);
  if (b.length > 4 && b[0] === 0 && b[2] === 0) return new TextDecoder("utf-16be").decode(b);
  try { t = new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { t = new TextDecoder("windows-1252").decode(b); }
  return t.replace(/^﻿/, "");
}

export function parseCsv(text) {
  const first = text.split(/\r?\n/).slice(0, 15).join("\n");
  const sep = [";", "\t", ","].sort((x, y) => count(first, y) - count(first, x))[0];
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"' && cell.trim() === "") { q = true; cell = ""; }
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function count(s, ch) {
  let n = 0, q = false;
  for (const c of s) { if (c === '"') q = !q; else if (c === ch && !q) n++; }
  return n;
}

// ---- Tableaux HTML (sans DOM, pour marcher aussi dans les tests) ----
function htmlTables(html) {
  const out = [];
  const decode = (s) => s.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, " ").trim();
  for (const t of html.match(/<table[\s\S]*?<\/table>/gi) || []) {
    const rows = [];
    for (const tr of t.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
      rows.push((tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) || []).map(decode));
    }
    if (rows.length) out.push(rows);
  }
  return out;
}

// ---- XLSX : petit lecteur ZIP + XML ----
async function inflateRaw(data) {
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([data]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Fichier Excel illisible.");
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  const td = new TextDecoder();
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = td.decode(b.subarray(p + 46, p + 46 + nlen));
    files[name] = { method, csize, off };
    p += 46 + nlen + elen + clen;
  }
  return async (name) => {
    const f = files[name];
    if (!f) return null;
    const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true);
    const data = b.subarray(start, start + f.csize);
    return td.decode(f.method === 0 ? data : await inflateRaw(data));
  };
}

const xmlText = (s) => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&");

function colIndex(ref) {
  let n = 0;
  for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

async function readXlsx(b) {
  const get = await unzip(b);
  const shared = [];
  const ss = await get("xl/sharedStrings.xml");
  if (ss) for (const si of ss.match(/<si>[\s\S]*?<\/si>/g) || []) shared.push(xmlText((si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).join("")));
  // Formats de date : styles dont le numFmt est une date
  const dateStyles = new Set();
  const st = await get("xl/styles.xml");
  if (st) {
    const custom = {};
    for (const m of st.matchAll(/<numFmt [^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)) custom[m[1]] = m[2];
    const xfs = (st.match(/<cellXfs[\s\S]*?<\/cellXfs>/) || [""])[0].match(/<xf [^>]*?\/?>/g) || [];
    xfs.forEach((xf, i) => {
      const id = +((xf.match(/numFmtId="(\d+)"/) || [])[1] || 0);
      if ((id >= 14 && id <= 22) || (custom[id] && /[dmy]/i.test(custom[id].replace(/\[[^\]]*\]/g, "")))) dateStyles.add(i);
    });
  }
  const wb = (await get("xl/workbook.xml")) || "";
  const rels = (await get("xl/_rels/workbook.xml.rels")) || "";
  const sheets = [];
  for (const m of wb.matchAll(/<sheet [^>]*name="([^"]*)"[^>]*r:id="([^"]*)"/g)) {
    const rel = rels.match(new RegExp('Id="' + m[2] + '"[^>]*Target="([^"]*)"')) || rels.match(new RegExp('Target="([^"]*)"[^>]*Id="' + m[2] + '"'));
    if (!rel) continue;
    const path = rel[1].startsWith("/") ? rel[1].slice(1) : "xl/" + rel[1].replace(/^\.\//, "");
    const xml = await get(path);
    if (!xml) continue;
    const rows = [];
    for (const r of xml.match(/<row[\s\S]*?<\/row>/g) || []) {
      const row = [];
      for (const c of r.match(/<c [^>]*?(\/>|>[\s\S]*?<\/c>)/g) || []) {
        const ref = (c.match(/ r="([A-Z]+)\d+"/) || [])[1];
        const t = (c.match(/ t="([^"]*)"/) || [])[1];
        const s = +((c.match(/ s="(\d+)"/) || [])[1] || -1);
        const v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let val = "";
        if (t === "s") val = shared[+v] ?? "";
        else if (t === "inlineStr") val = xmlText((c.match(/<is>[\s\S]*?<\/is>/) || [""])[0]);
        else if (t === "str" || t === "e") val = v != null ? xmlText(v) : "";
        else if (v != null) { val = Number(v); if (dateStyles.has(s)) val = { serial: val }; }
        const i = ref ? colIndex(ref) : row.length;
        while (row.length < i) row.push("");
        row[i] = val;
      }
      rows.push(row);
    }
    sheets.push({ name: xmlText(m[1]), rows });
  }
  return sheets;
}

// ---- Montants et dates ----
export function parseAmount(v) {
  if (typeof v === "number") return v;
  if (v == null || typeof v === "object") return NaN;
  let s = String(v).replace(/[\s  €]|EUR/gi, "");
  if (!s) return NaN;
  const neg = /^\(.*\)$/.test(s) || s.endsWith("-") || s.startsWith("−");
  s = s.replace(/[()]/g, "").replace(/-$/, "").replace(/^−/, "-");
  if (s.includes(",") && s.includes(".")) {
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else s = s.replace(",", ".");
  const m = s.match(/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/);
  if (!m) return NaN;
  const n = parseFloat(m[0]);
  return neg ? -Math.abs(n) : n;
}

export function parseDate(v) {
  if (v && typeof v === "object" && "serial" in v) v = v.serial;
  if (typeof v === "number") {
    if (v > 20000 && v < 80000) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
      return d.toISOString().slice(0, 10);
    }
    return null;
  }
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0");
  const mw = monthWords(s);
  if (mw) return mw;
  m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? "20" + m[3] : m[3];
    const mo = +m[2], d = +m[1];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const dt = new Date(+y, mo - 1, d);
    if (dt.getMonth() !== mo - 1) return null;
    return y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  }
  return null;
}

// « 3 nov. 2026 », « 03 Nov 2026 », « Nov 3, 2026 », « 3 novembre 2026 »
const MW = { JAN: 1, JANV: 1, FEB: 2, FEV: 2, FEVR: 2, MAR: 3, MARS: 3, APR: 4, AVR: 4, MAY: 5, MAI: 5, JUN: 6, JUIN: 6, JUL: 7, JUIL: 7,
  AUG: 8, AOU: 8, AOUT: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12 };
function monthWords(s) {
  const n = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const mon = (w) => MW[w] || MW[w.slice(0, 4)] || MW[w.slice(0, 3)];
  let m = n.match(/^(\d{1,2})\s+([A-Z]{3,9})\.?,?\s+(\d{4})/);
  let d, mo, y;
  if (m && mon(m[2])) { d = +m[1]; mo = mon(m[2]); y = m[3]; }
  else { m = n.match(/^([A-Z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/); if (m && mon(m[1])) { d = +m[2]; mo = mon(m[1]); y = m[3]; } }
  if (!mo || d < 1 || d > 31) return null;
  return y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
}
