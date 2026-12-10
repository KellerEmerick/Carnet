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

// Mise en page réelle Caisse d'Épargne (montant signé « + »/« - » dans une seule colonne, synthèse, « (suite) »), données inventées
import { analysePdf } from "../js/pdf.js";
const L = (y, ...parts) => parts.map(([s, x]) => ({ s, x, y, w: s.length * 4.4, h: 8 }));
test("PDF Caisse d'Épargne (vraie mise en page) : signes, synthèse, livret et parts sociales", () => {
  const p1 = [
    ...L(557, ["Votre relevé de comptes N°", 43], ["3", 254], ["au", 268], ["31/07/2026", 291]),
    ...L(528, ["LA CAISSE D'EPARGNE", 44], ["VOUS INFORME", 162]),
    ...L(513, ["De nouvelles conditions au 01/11/2026 s'appliqueront", 57]),
    ...L(418, ["COMPTE DE DEPOT", 43], ["N°", 241], ["11315", 252], ["00001", 277], ["04000000001", 301], ["Solde au", 379], ["31/07/2026", 413], ["-", 523], ["100,00", 528]),
    ...L(399, ["LIV DEVT DURABLE ET SOLIDAIRE", 43], ["N°", 241], ["11315", 252], ["00001", 277], ["06000000002", 301], ["Solde au", 379], ["31/07/2026", 413], ["+", 526], ["10,00", 532]),
    ...L(389, ["PARTS SOCIALES", 43], ["Nombre", 147], ["10", 178], ["N°", 241], ["11315", 252], ["00001", 277], ["37000000003", 301], ["Solde au", 379], ["31/07/2026", 413], ["+", 521], ["200,00", 528]),
    ...L(336, ["COMPTE DE DEPOT", 43], ["- N°", 132], ["04000000001", 150]),
    ...L(322, ["DATE", 61], ["DATE DE", 125], ["MONTANT", 512]),
    ...L(300, ["SOLDE", 51], ["CREDITEUR", 81], ["AU", 130], ["30/06/2026", 143], ["+", 513], ["1 000,00", 520]),
    ...L(287, ["VIREMENTS RECUS", 184]),
    ...L(275, ["02/07/2026", 54], ["02/07/2026", 122], ["VIR INST Jean Test", 184], ["+", 521], ["800,00", 528]),
    ...L(266, ["Envoye depuis Revolut", 184]),
    ...L(258, ["-Provenance :", 184], ["Jean Test", 236]),
    ...L(132, ["RETRAITS", 184], ["carte bancaire", 226], ["N°", 283], ["9999", 294]),
    ...L(120, ["15/07/2026", 54], ["15/07/2026", 122], ["RETRAIT DAB 13-07", 184], ["-", 528], ["50,00", 533]),
  ];
  const p2 = [
    ...L(722, ["D'OPERATION", 45], ["VALEUR", 128], ["COMPTE DE DEPOT", 184], ["N°", 264], ["11315", 275], ["00001", 299], ["04000000001", 324], ["(suite)", 375]),
    ...L(710, ["PAIEMENTS", 185], ["carte bancaire", 233]),
    ...L(698, ["20/07/2026", 54], ["20/07/2026", 122], ["CB BOULANGERIE FACT 180726", 184], ["-", 523], ["1 850,00", 528]),
    ...L(599, ["SOLDE", 51], ["DEBITEUR", 81], ["AU", 124], ["31/07/2026", 138], ["-", 522], ["100,00", 527]),
    ...L(557, ["LIV DEVT DURABLE ET SOLIDAIRE", 43], ["- N°", 198], ["06000000002", 216]),
    ...L(521, ["SOLDE", 51], ["CREDITEUR", 81], ["+", 529], ["0,00", 536]),
    ...L(509, ["12/05/2026", 54], ["16/05/2026", 122], ["OUVERTURE VIR INTERNE", 184], ["+", 521], ["10,00", 528]),
    ...L(436, ["SOLDE", 51], ["CREDITEUR", 81], ["AU", 130], ["31/07/2026", 143], ["+", 524], ["10,00", 531]),
  ];
  const [cc, ldds, ps] = analysePdf([p1, p2], "x.pdf");
  assert.equal(cc.ident, "04000000001");
  assert.deepEqual(cc.tx.map((t) => [t.d, t.a, t.l]), [["2026-07-02", 800, "VIR INST Jean Test"], ["2026-07-15", -50, "RETRAIT DAB 13-07"], ["2026-07-20", -1850, "CB BOULANGERIE FACT 180726"]]);
  assert.deepEqual(cc.balance, { date: "2026-07-31", bal: -100 });
  assert.equal(ldds.type, "livret"); assert.equal(ldds.name, "LDDS Caisse d’Épargne");
  assert.equal(ldds.tx.length, 1); assert.equal(ldds.balance.bal, 10);
  assert.equal(ps.name, "Parts sociales Caisse d’Épargne"); assert.equal(ps.balance.bal, 200); assert.equal(ps.tx.length, 0);
});
