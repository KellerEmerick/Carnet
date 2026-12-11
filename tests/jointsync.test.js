import { test } from "node:test";
import assert from "node:assert/strict";
import * as JS from "../js/jointsync.js";

const phone = (budget = 300) => ({ accounts: [{ id: "j", name: "Joint", type: "joint", match: [] }, { id: "c", type: "courant" }], tx: [], joint: { budget } });
// un « serveur » : la dernière version écrite
function sync(state, server, now) {
  const doc = JS.merge(JS.prepare(state, now), server.doc, now);
  JS.apply(state, doc);
  if (!JS.same(doc, server.doc)) server.doc = doc;
}
const joint = (s) => s.tx.filter((t) => t.acc === s.accounts.find((a) => a.type === "joint").id).map((t) => t.l + ":" + t.a + ":" + (t.c || "")).sort();

test("ajout, modification, suppression et budget passent d'un téléphone à l'autre", () => {
  const A = phone(), B = phone(150), srv = { doc: null };
  A.tx.push({ id: "a1", acc: "j", d: "2026-12-01", l: "Courses", a: -40, c: "courses", src: "main" });
  A.tx.push({ id: "p1", acc: "c", d: "2026-12-01", l: "Perso", a: -10, src: "main" });
  sync(A, srv, 1000); sync(B, srv, 2000);
  assert.deepEqual(joint(B), ["Courses:-40:courses"]);
  assert.equal(B.tx.length, 1, "les dépenses perso ne sont pas partagées");
  // B a synchronisé après : son budget (150) est le dernier modifié… A le remet à 300
  A.joint.budget = 320; sync(A, srv, 3000); sync(B, srv, 4000);
  assert.equal(B.joint.budget, 320);
  // B modifie, A supprime une autre
  B.tx.find((t) => t.id === "a1").a = -45;
  B.tx.push({ id: "b1", acc: "j", d: "2026-12-02", l: "Pain", a: -3, c: "courses", src: "main" });
  sync(B, srv, 5000); sync(A, srv, 6000);
  assert.deepEqual(joint(A), ["Courses:-45:courses", "Pain:-3:courses"]);
  A.tx = A.tx.filter((t) => t.id !== "b1"); sync(A, srv, 7000); sync(B, srv, 8000);
  assert.deepEqual(joint(B), ["Courses:-45:courses"]);
  // plus rien à écrire : la version en ligne ne bouge plus
  const before = srv.doc; sync(A, srv, 9000); sync(B, srv, 9500);
  assert.equal(srv.doc, before);
});

test("le même relevé importé des deux côtés n'est compté qu'une fois", () => {
  const A = phone(), B = phone(), srv = { doc: null };
  const imp = (id, l, a) => ({ id, acc: "j", d: "2026-11-05", l, a, src: "import", c: "courses" });
  A.tx.push(imp("x1", "CB CARREFOUR", -20), imp("x2", "CB CARREFOUR", -20), imp("x3", "VIR ANAIS", 150));
  B.tx.push(imp("y1", "CB CARREFOUR", -20), imp("y3", "VIR ANAIS", 150));
  sync(A, srv, 1000); sync(B, srv, 2000); sync(A, srv, 3000); sync(B, srv, 4000);
  assert.deepEqual(joint(A), joint(B));
  assert.deepEqual(joint(A), ["CB CARREFOUR:-20:courses", "CB CARREFOUR:-20:courses", "VIR ANAIS:150:courses"]);
});

test("un téléphone sans compte joint le reçoit", () => {
  const A = phone(), srv = { doc: null };
  const B = { accounts: [], tx: [], joint: { budget: 300 } };
  A.tx.push({ id: "a1", acc: "j", d: "2026-12-01", l: "Courses", a: -40, src: "main" });
  A.accounts[0].anchor = { bal: 500, date: "2026-12-01", at: 5 };
  sync(A, srv, 1000); sync(B, srv, 2000);
  assert.equal(B.accounts[0].type, "joint");
  assert.equal(B.accounts[0].anchor.bal, 500);
  assert.equal(joint(B).length, 1);
});
