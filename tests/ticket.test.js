import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTicket, amountsIn } from "../js/ticket.js";

test("montants d'une ligne, y compris les erreurs de lecture courantes", () => {
  assert.deepEqual(amountsIn("TOTAL 1 234,50 €"), [1234.5]);
  assert.deepEqual(amountsIn("CB 12.3O EUR"), [12.3]);
  assert.deepEqual(amountsIn("2 x 1,99   3,98"), [1.99, 3.98]);
});

test("ticket de supermarché : total, enseigne, date", () => {
  const t = `CARREFOUR MARKET
12 rue des Exemples
75000 PARIS
LAIT DEMI ECREME 1,15
PAIN COMPLET 2,40
POMMES 3,62
SOUS-TOTAL 7,17
REMISE FIDELITE -0,50
TOTAL A PAYER 6,67
CB SANS CONTACT 6,67
TVA 5,5% 0,35
03/12/2026 18:42`;
  const r = parseTicket(t, "2026-12-12");
  assert.equal(r.total, 6.67);
  assert.equal(r.merchant, "Carrefour"); assert.equal(r.sure, true); assert.equal(r.cat, "courses");
  assert.equal(r.date, "2026-12-03");
});

test("magasin inconnu : on ne l'invente pas, mais on propose la première ligne", () => {
  const t = `Boulangerie Du Coin
3 place Exemple
TEL 01 23 45 67 89
Baguette 1,20
Croissant x2 2,40
Total
3,60
Merci de votre visite`;
  const r = parseTicket(t, "2026-12-12");
  assert.equal(r.total, 3.6);
  assert.equal(r.sure, false); assert.equal(r.merchant, "");
  assert.equal(r.guess, "Boulangerie Du Coin");
});

test("facture : net à payer prioritaire sur le total HT", () => {
  const t = `FACTURE N° 2026-0042
Total HT 100,00
TVA 20% 20,00
Total TTC 120,00
Net à payer 120,00 €
Date : 10/11/2026`;
  const r = parseTicket(t, "2026-12-12");
  assert.equal(r.total, 120); assert.equal(r.guess, ""); assert.equal(r.date, "2026-11-10");
});

test("sans mot « total » : le montant qui revient deux fois", () => {
  const r = parseTicket("XYZ\nArticle 4,00\nArticle 5,50\n9,50\nPayé 9,50", "2026-12-12");
  assert.equal(r.total, 9.5);
});
