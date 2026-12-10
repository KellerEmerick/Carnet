// Lecture des relevés PDF (faux relevés générés pour les tests).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as pdfjs from "../js/vendor/pdf.min.mjs";
import { readPdf, isPdf } from "../js/pdf.js";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("../js/vendor/pdf.worker.min.mjs", import.meta.url).pathname;
const load = (n) => { const b = fs.readFileSync(new URL("./fixtures/" + n, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };

test("PDF Caisse d'Épargne : deux comptes, débits/crédits, soldes", async () => {
  const buf = load("caisse-epargne.pdf");
  assert.ok(isPdf(buf));
  const [cc, livret] = await readPdf(buf);
  assert.equal(cc.bank, "Caisse d’Épargne");
  assert.equal(cc.ident, "04123456789");
  assert.equal(cc.tx.length, 5);
  assert.deepEqual(cc.tx[0], { d: "2026-11-03", l: "CB CARREFOUR MARKET FACT 021126", a: -45.8, bankCat: "" });
  assert.equal(cc.tx[1].a, 2150);
  assert.deepEqual(cc.balance, { date: "2026-11-30", bal: 2237.3 });
  assert.equal(livret.type, "livret");
  assert.equal(livret.tx[0].a, 200);
  assert.equal(livret.balance.bal, 5200);
});

test("PDF Revolut : dates en lettres, colonne Solde ignorée", async () => {
  const [r] = await readPdf(load("revolut.pdf"));
  assert.equal(r.bank, "Revolut");
  assert.deepEqual(r.tx.map((t) => [t.d, t.a]), [["2026-11-01", 200], ["2026-11-03", -38.67], ["2026-12-16", -12]]);
  assert.equal(r.balance.bal, 199.33);
});
