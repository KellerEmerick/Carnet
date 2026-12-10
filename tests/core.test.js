import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readBankFile, parseAmount, parseDate } from "../js/parse.js";
import { analyse } from "../js/importer.js";
import { emptyState, defaultCategories, defaultRules } from "../js/defaults.js";
import * as M from "../js/model.js";

const fx = (n) => readFileSync(new URL("./fixtures/" + n, import.meta.url));
const load = async (n) => analyse(await readBankFile(fx(n), n), n);

test("montants et dates", () => {
  assert.equal(parseAmount("-1 234,56 €"), -1234.56);
  assert.equal(parseAmount("1,234.56"), 1234.56);
  assert.equal(parseAmount("(12,00)"), -12);
  assert.equal(parseDate("28/11/2026"), "2026-11-28");
  assert.equal(parseDate("2026-11-03 14:22:10"), "2026-11-03");
  assert.equal(parseDate("31/02/2026"), null);
  assert.equal(parseDate({ serial: 46000 }), "2025-12-09");
});

test("Caisse d'Épargne : opérations, banque, compte, solde", async () => {
  const [r] = await load("caisse-epargne.csv");
  assert.equal(r.bank, "Caisse d’Épargne");
  assert.equal(r.ident, "04123456789");
  assert.ok(r.tx.length > 40);
  assert.ok(r.tx.some((t) => t.l.includes("SALAIRE") && t.a === 2150));
  assert.ok(r.tx.every((t) => t.a !== 0));
  assert.deepEqual(r.balance, { date: "2026-12-08", bal: 1234.56 });
});

test("Revolut : frais, opérations en attente et coffres ignorés, solde", async () => {
  const [r] = await load("revolut.csv");
  assert.equal(r.bank, "Revolut");
  assert.ok(!r.tx.some((t) => t.l === "Pending shop"));
  assert.ok(!r.tx.some((t) => t.l === "Vers coffre"));
  assert.ok(r.balance && r.balance.date <= "2026-12-08");
});

test("LCL sans en-tête et Crédit Agricole xlsx", async () => {
  const [l] = await load("lcl.csv");
  assert.equal(l.tx.length, 3);
  assert.equal(l.tx[1].a, -780);
  const [c] = await load("credit-agricole.xlsx");
  assert.equal(c.bank, "Crédit Agricole");
  assert.equal(c.ident, "98765432101");
  assert.deepEqual(c.tx.map((t) => [t.d, t.a]), [["2026-11-04", -45.2], ["2026-11-28", 1800]]);
});

async function setup() {
  const s = emptyState();
  const [ce] = await load("caisse-epargne.csv");
  const [rv] = await load("revolut.csv");
  const a = M.createAccount(s, { name: "Caisse d’Épargne", bank: ce.bank, ident: ce.ident });
  const b = M.createAccount(s, { name: "Revolut", bank: rv.bank });
  M.importTx(s, a, ce); M.importTx(s, b, rv); M.linkInternal(s);
  return { s, a, b, ce, rv };
}

test("import : doublons, classement, virements internes", async () => {
  const { s, a, ce } = await setup();
  const n = s.tx.length;
  const again = M.importTx(s, a, ce);
  assert.equal(again.added, 0);
  assert.equal(s.tx.length, n);
  assert.equal(M.matchAccount(s, ce), a);
  const loyer = s.tx.find((t) => t.l.includes("FONCIA"));
  assert.equal(loyer.c, "logement");
  const vir = s.tx.filter((t) => t.c === "interne");
  assert.ok(vir.length >= 10, "virements CE → Revolut reconnus : " + vir.length);
});

test("paie à date fixe, périodes et prévisionnel", async () => {
  const { s } = await setup();
  s.pay = { mode: "fixe", day: 28 };
  const p = M.currentPeriod(s, "2026-12-08");
  assert.equal(p.start, "2026-11-27"); // le 28/11/2026 est un samedi : paie le vendredi 27
  assert.equal(p.next, "2026-12-28");
  const f = M.forecast(s, "2026-12-08");
  assert.ok(f.fixed.some((x) => x.label.includes("NETFLIX") && x.d === "2026-12-12"));
  assert.ok(!f.fixed.some((x) => x.label.includes("LOYER")), "loyer du 5 déjà passé");
  s.planned.push({ id: "p1", d: "2026-12-18", l: "Garage", a: -350 });
  const g = M.forecast(s, "2026-12-08");
  assert.equal(Math.round((f.left - g.left) * 100) / 100, 350);
});

test("paie repérée automatiquement", async () => {
  const { s } = await setup();
  const sal = M.salaryInfo(s);
  assert.match(sal.kw, /SALAIRE/);
  const p = M.currentPeriod(s, "2026-12-08");
  assert.equal(p.start, "2026-11-27");
});

test("charges fixes repérées", async () => {
  const { s } = await setup();
  const r = M.recurring(s, "2026-12-08");
  const names = r.map((x) => x.label);
  assert.ok(names.some((l) => l.includes("FONCIA")));
  assert.ok(names.some((l) => l.includes("NETFLIX")));
  assert.ok(!names.some((l) => l.includes("CARREFOUR")));
});

test("dépense Apple Pay remplacée par la vraie opération, et règle apprise", async () => {
  const s = emptyState();
  const a = M.createAccount(s, { name: "CE" });
  M.addManual(s, { d: "2026-12-06", l: "Chez Toto", a: 23.4, c: "sorties", src: "applepay" });
  s.planned.push({ id: "p", d: "2026-12-10", l: "Courses", a: -60 });
  const r = M.importTx(s, a, { tx: [{ d: "2026-12-07", l: "CB CHEZ TOTO 06/12", a: -23.4 }, { d: "2026-12-09", l: "CB LIDL", a: -61.5 }] });
  assert.equal(r.replaced, 1);
  assert.equal(r.plannedDone, 1);
  assert.equal(s.tx.length, 2);
  assert.equal(s.tx.find((t) => t.l.includes("TOTO")).c, "sorties");
  assert.equal(M.categorize(s, "CB CHEZ TOTO 03/01", -10), "sorties");
});

test("crédit immo : capital restant dû", () => {
  const ls = M.loanStatus({ amount: 200000, rate: 3.5, months: 300, start: "2024-01-05" }, "2026-12-08");
  assert.equal(ls.payment, 1001.25);
  assert.equal(ls.paid, 36);
  assert.ok(ls.crd > 183000 && ls.crd < 186000);
});

test("compte joint du mois", () => {
  const s = emptyState(); s.joint.budget = 150;
  const j = M.createAccount(s, { name: "Joint", type: "joint" });
  M.importTx(s, j, { tx: [{ d: "2026-12-01", l: "VIR EMERICK", a: 75 }, { d: "2026-12-01", l: "VIR ANAIS", a: 75 }, { d: "2026-12-04", l: "CB LIDL", a: -42.1 }] });
  const m = M.jointMonth(s, "2026-12");
  assert.equal(m.inn, 150); assert.equal(m.spent, 42.1); assert.equal(m.left, 107.9);
});

test("dépense saisie après le solde, le même jour, est déduite", () => {
  const s = emptyState();
  const a = M.createAccount(s, { name: "LCL" });
  a.anchor = { date: "2026-12-10", bal: 850, at: Date.now() - 1000 };
  M.addManual(s, { d: "2026-12-10", l: "Pharmacie", a: 12.5 });
  assert.equal(M.balanceAt(s, a, "2026-12-10"), 837.5);
});

test("stats : moyennes, commerçants, année", async () => {
  const { s } = await setup();
  s.pay = { mode: "fixe", day: 28 };
  const tr = M.trends(s, "2026-12-08");
  assert.ok(tr.past.length >= 4);
  assert.ok(tr.avgOut > 800 && tr.avgOut < 1600, "moyenne " + tr.avgOut);
  assert.ok(tr.merchants[0].total > 0);
  assert.ok(tr.cats.some((c) => c.c === "logement" && Math.round(c.avg) === 780));
  assert.equal(tr.wd.length, 7);
});

test("primes : net calculé et moyennes", () => {
  const s = emptyState();
  s.primeRates = { cotis: 22, pas: 10 };
  assert.equal(M.primeNet(s, 1000), 702);
  s.primes = [{ id: "a", month: "2026-11", brut: 1000, net: 702 }, { id: "b", month: "2026-10", brut: 500, net: 351 }];
  const st = M.primeStats(s, "2026-12-08");
  assert.equal(st.avg6, 526.5);
  assert.equal(st.yearNet, 1053);
});

test("remboursement attendu retrouvé à l'import", () => {
  const s = emptyState();
  const a = M.createAccount(s, { name: "CE" });
  s.reimb.push({ id: "r", l: "Mutuelle dentiste", a: 85, d: "2026-11-20", done: false });
  M.importTx(s, a, { tx: [{ d: "2026-12-02", l: "VIR MUTUELLE XYZ", a: 85 }] });
  assert.equal(s.reimb[0].done, true);
});

test("objectif et simulateur", () => {
  const g = M.goalStatus({ target: 1500, saved: 300, date: "2027-06-01" }, "2026-12-08");
  assert.equal(g.months, 6); assert.equal(g.perMonth, 200);
  assert.equal(M.monthsToReach(0, 200, 1000), 5);
  assert.equal(M.valueAfter(0, 100, 12, 0), 1200);
});

test("abonnements et alerte de prix", () => {
  const s = emptyState();
  const a = M.createAccount(s, { name: "CE" });
  const tx = ["2026-08-12", "2026-09-12", "2026-10-12", "2026-11-12"].map((d, i) => ({ d, l: "PRLV SEPA NETFLIX.COM", a: i < 3 ? -13.49 : -15.99 }));
  M.importTx(s, a, { tx });
  const al = M.subAlerts(s, "2026-12-01");
  assert.ok(al.some((x) => x.kind === "prix" && x.to === 15.99), JSON.stringify(al));
});

test("dépenses à classer : une question par commerçant, puis plus jamais", () => {
  const s = emptyState();
  const acc = M.createAccount(s, { name: "CC", type: "courant" });
  M.importTx(s, acc, { tx: [
    { d: "2026-12-02", l: "CB BOUTIQUE ZEPHYR 01/12", a: -23.5 }, { d: "2026-12-05", l: "CB BOUTIQUE ZEPHYR 04/12", a: -12 },
    { d: "2026-12-06", l: "CB LA PETITE FOLIE", a: -40 }], balance: null });
  const todo = M.toClassify(s);
  assert.equal(todo.length, 2);
  assert.equal(todo[0].n, 2);
  M.classifyGroup(s, todo[0], "shopping");
  assert.equal(M.toClassify(s).length, 1);
  M.importTx(s, acc, { tx: [{ d: "2026-12-09", l: "CB BOUTIQUE ZEPHYR 08/12", a: -5 }], balance: null });
  assert.equal(s.tx.find((t) => t.l.includes("08/12")).c, "shopping");
  s.classifySkip[M.toClassify(s)[0].key] = 1;
  assert.equal(M.toClassify(s).length, 0);
});

test("formats de fichiers tolérés : Revolut « Sortants/Entrants », dates en lettres, UTF-16, en-tête inconnu", async () => {
  const enc = (t) => new TextEncoder().encode(t).buffer;
  const fr = analyse(await readBankFile(enc(`Date,Description,Sortants,Entrants,Solde\n3 nov. 2026,Carrefour,"23,40 €",,"176,60 €"\n1 nov. 2026,Recharge,,"200,00 €","200,00 €"\n`), "x.csv"), "x.csv")[0];
  assert.deepEqual(fr.tx.map((t) => [t.d, t.a]), [["2026-11-03", -23.4], ["2026-11-01", 200]]);
  assert.equal(fr.balance.bal, 176.6);
  const en = analyse(await readBankFile(enc(`Date,Description,Money out,Money in,Balance\n"Nov 3, 2026",Carrefour,€23.40,,€176.60\n`), "x.csv"), "x.csv")[0];
  assert.equal(en.tx[0].a, -23.4);
  const t = "Date\tDescription\tAmount\r\n2026-11-03\tCarrefour\t-23.40\r\n";
  const b = new Uint8Array(2 + t.length * 2); b[0] = 0xFF; b[1] = 0xFE;
  for (let i = 0; i < t.length; i++) b[2 + i * 2] = t.charCodeAt(i);
  assert.equal(analyse(await readBankFile(b.buffer, "x.csv"), "x.csv")[0].tx[0].a, -23.4);
  const odd = analyse(await readBankFile(enc(`Relevé\nQuand;Quoi;Combien\n03/11/2026;Carrefour;-23,40\n04/11/2026;Boulangerie;-3,10\n`), "x.csv"), "x.csv")[0];
  assert.equal(odd.tx.length, 2);
});

test("relevé Revolut en plusieurs parties (récapitulatif, infos, opérations, en attente, coffre)", async () => {
  const r = analyse(await readBankFile(fx("revolut-releve.csv"), "B32ED1FA.csv"), "B32ED1FA.csv");
  assert.equal(r.length, 2);
  assert.equal(r[0].bank, "Revolut");
  assert.equal(r[0].type, "courant");
  assert.deepEqual(r[0].tx.map((t) => t.a), [200, -23.4, -38]);   // l'opération « en attente » est ignorée
  assert.equal(r[0].balance.bal, 238.6);
  assert.equal(r[1].type, "livret");
});

test("Revolut : plusieurs périodes dans un fichier = un seul compte", async () => {
  const b = fx("revolut-multi.csv");
  const res = analyse(await readBankFile(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), "x.csv"), "x.csv");
  const cur = res.filter((r) => r.type === "courant");
  assert.equal(cur.length, 1);
  assert.equal(cur[0].tx.length, 5);
  assert.equal(cur[0].balance.bal, 920);
  assert.equal(res.filter((r) => r.type === "livret").length, 1);
});

test("nouvelles catégories : change de devise, voyages, frais", () => {
  const s = emptyState();
  assert.equal(M.categorize(s, "Exchanged to USD", -50), "change");
  assert.equal(M.categorize(s, "Échangé en EUR", 45), "change");
  assert.equal(M.categorize(s, "AIRBNB * HM123", -200), "voyages");
  assert.equal(M.categorize(s, "FRAIS TENUE DE COMPTE", -2), "frais");
  assert.equal(M.categorize(s, "GRAND FRAIS NANTES", -20), "courses");
  assert.equal(M.categorize(s, "VETERINAIRE DU PARC", -60), "animaux");
});

test("Revolut relevé complet : devises réunies, joint et Pockets à part", async () => {
  const b = fx("revolut-complet.csv");
  const res = analyse(await readBankFile(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), "x.csv"), "x.csv");
  const [perso, joint, poche] = res;
  assert.equal(res.length, 3); // la vieille poche fermée est ignorée
  assert.equal(perso.type, "courant");
  assert.equal(perso.tx.length, 5);
  assert.equal(perso.balance.bal, 130);
  assert.equal(perso.ident, "FR7628233000010000000000001");
  assert.equal(joint.type, "joint");
  assert.equal(joint.balance.bal, 50);
  assert.equal(poche.name, "Pocket Vacances");
  assert.equal(poche.balance.bal, 40);
  const S = emptyState(); S.profile = "emerick";
  assert.equal(M.categorize(S, perso.tx[0].l, 200, perso.tx[0].bankCat), "interne");
  assert.equal(M.categorize(S, "Change en USD", -10, "Changes"), "change");
  assert.equal(M.categorize(S, "Sur la Pocket EUR Vacances depuis EUR", -40, "Autres"), "epargne");
  assert.equal(M.categorize(S, "To Emerick Martin", -100, "Autres"), "interne");
});

test("catégories Virements et Wero", () => {
  const S = emptyState(); S.profile = "emerick";
  assert.equal(M.categorize(S, "VIR INST NICOLAS R", -50), "virements");
  assert.equal(M.categorize(S, "Virement à : JEAN DUPONT", -20), "virements");
  assert.equal(M.categorize(S, "Virement de : JEAN DUPONT", 20), "virements");
  assert.equal(M.categorize(S, "VIR INST WERO JEAN D", -15), "wero");
  assert.equal(M.categorize(S, "WERO MARIE", 12), "wero");
  assert.equal(M.categorize(S, "VIR INST Emerick Martin", 800), "interne");
  assert.equal(M.categorize(S, "VIR SEPA ACME SALAIRE NOV", 2000), "revenus");
  assert.equal(M.categorize(S, "VIR SEPA CAF DES ALPES", 200), "aides");
  assert.equal(M.categorize(S, "OUVERTURE VIR INTERNE", 100), "interne");
});

test("Wero et virements à moi-même = transferts", () => {
  const S = emptyState(); S.profile = "emerick";
  for (const l of ["VIR INST WERO EMERICK MARTIN", "WERO Emerick Martin", "Paiement Wero de EMERICK MARTIN", "Virement de : EMERICK JEAN MARTIN", "To Emerick Martin", "VIR SEPA M. EMERICK MARTIN"])
    assert.equal(M.categorize(S, l, -50), "interne", l);
  assert.equal(M.categorize(S, "Virement à : ANAIS DUPONT & EMERICK MARTIN", -100), "versjoint");
  assert.equal(M.categorize(S, "WERO JEAN DUPONT", -15), "wero");
  assert.equal(M.categorize(S, "CB EMERICK BURGER", -15), "autre");
});

test("notaire = exceptionnel, hors dépenses de vie", () => {
  const s = emptyState();
  s.categories = defaultCategories(); s.rules = defaultRules();
  assert.equal(M.categorize(s, "VIR SEPA SCP DUPONT ET ASSOCIES", -3400), "exceptionnel");
  assert.equal(M.categorize(s, "PRLV OFFICE NOTARIAL DE LYON", -800), "exceptionnel");
  assert.notEqual(M.categorize(s, "CB SCP MEDECINS", -25), "exceptionnel");
  const a = M.createAccount(s, { name: "CE" });
  M.importTx(s, a, { tx: [{ d: "2026-11-03", l: "VIR SEPA SCP DUPONT", a: -3400 }, { d: "2026-11-04", l: "CB CARREFOUR", a: -50 }] });
  const t = M.totals(s, { start: "2026-11-01", end: "2026-11-30" });
  assert.equal(t.out, 50); assert.equal(t.exc, 3400);
  assert.equal(M.trends(s, "2026-12-08", 1).past.length, 1);
});

test("mode simple : salaire + primes + CAF − charges − épargne", () => {
  const s = emptyState();
  const sp = M.simpleState(s);
  sp.salary = 2000; sp.save = 200;
  sp.charges = [{ id: "a", name: "Loyer", amount: 700 }, { id: "b", name: "Taxe foncière", amount: 600, per: "an" }];
  assert.equal(M.chargesTotal(s), 750);
  sp.months["2026-12"] = { prime: 300, caf: 120, exp: [{ id: "x", l: "Garage", a: 150 }] };
  const r = M.simpleMonth(s, "2026-12");
  assert.equal(r.income, 2420); assert.equal(r.left, 2420 - 750 - 200 - 150);
  assert.equal(M.simpleMonth(s, "2027-01").left, 2000 + 120 - 750 - 200); // CAF reprise
});

test("mode simple : la CAF revient 3 mois", () => {
  const s = emptyState();
  const sp = M.simpleState(s);
  sp.months["2026-10"] = { caf: 180 };
  assert.equal(M.simpleMonth(s, "2026-11").caf, 180);
  assert.equal(M.simpleMonth(s, "2026-12").caf, 180);
  assert.equal(M.simpleMonth(s, "2026-12").cafFrom, "2026-10");
  assert.equal(M.simpleMonth(s, "2027-01").cafSet, false);
});

test("mode simple : rentrée de chaque mois", () => {
  const s = emptyState();
  const sp = M.simpleState(s);
  sp.salary = 1000; sp.incomes.push({ id: "p", name: "Pension", amount: 200, from: "2026-12" });
  assert.equal(M.simpleMonth(s, "2026-11").income, 1000);
  assert.equal(M.simpleMonth(s, "2027-03").income, 1200);
  sp.months["2027-03"] = { incOff: ["p"] };
  assert.equal(M.simpleMonth(s, "2027-03").income, 1000);
});

test("virements : prénom + nom, sans les seconds prénoms", async () => {
  const { prettyLabel } = await import("../js/util.js");
  assert.equal(prettyLabel("Virement à : JEAN PAUL MARIE MARTIN"), "Jean Martin");
  assert.equal(prettyLabel("VIR INST LUCIE D MERCI POUR HIER"), "Lucie D.");
  assert.equal(prettyLabel("To Hélène Rose Petit"), "Hélène Petit");
  assert.equal(prettyLabel("CB CARREFOUR MARKET 12/11"), "Carrefour Market");
});

test("versement automatique mensuel sur un livret", async () => {
  const M = await import("../js/model.js");
  const acc = { id: "x", type: "livret", anchor: { bal: 340, date: "2026-12-10" }, auto: { amount: 30, day: 5, from: "2026-12-10" } };
  const st = { tx: [], accounts: [acc], positions: [] };
  assert.equal(M.balanceAt(st, acc, "2026-12-31"), 340);
  assert.equal(M.balanceAt(st, acc, "2027-01-05"), 370);
  assert.equal(M.balanceAt(st, acc, "2027-03-10"), 430);
});

test("mode simple : CAF par trimestre depuis novembre", () => {
  const s = emptyState();
  const sp = M.simpleState(s);
  sp.cafStart = "2026-11";
  sp.months["2026-12"] = { caf: 150 }; // saisie en décembre
  assert.equal(M.simpleMonth(s, "2027-01").caf, 150);
  assert.equal(M.simpleMonth(s, "2027-02").cafSet, false); // février : à indiquer
  sp.months["2027-02"] = { caf: 90 };
  assert.equal(M.simpleMonth(s, "2027-04").caf, 90);
  assert.equal(M.simpleMonth(s, "2027-05").cafSet, false);
});

test("prêt en deux parties lu dans les tableaux d'amortissement", () => {
  const crd = (amount, pay, rate, n) => { const out = []; let c = amount; for (let k = 0; k < n; k++) { c = Math.round((c * (1 + rate / 1200) - pay) * 100) / 100; out.push(Math.max(0, c)); } return out; };
  const loan = { parts: [
    { name: "Principal", amount: 100000, rate: 3, months: 240, payment: 554.6, start: "2026-10-05", crd: crd(100000, 554.6, 3, 240) },
    { name: "Taux zéro", amount: 12000, rate: 0, months: 240, payment: 50, start: "2026-10-05", crd: crd(12000, 50, 0, 240) },
  ] };
  const ls = M.loanStatus(loan, "2026-12-10");
  assert.equal(ls.payment, 604.6);
  assert.equal(ls.paid, 3);
  assert.equal(ls.crd, Math.round((loan.parts[0].crd[2] + loan.parts[1].crd[2]) * 100) / 100);
  assert.equal(ls.parts.length, 2);
  assert.equal(M.loanStatus(loan, "2026-10-01").crd, 112000);
});

test("plusieurs prêts saisis à la main : additionnés", () => {
  const a = M.loanPart({ name: "A", amount: 100000, rate: 3, months: 240, start: "2026-10-05" });
  const b = M.loanPart({ name: "B", amount: 12000, rate: 0, months: 240, start: "2026-10-05" });
  assert.equal(b.payment, 50);
  const ls = M.loanStatus({ parts: [a, b] }, "2026-12-10");
  assert.equal(ls.payment, Math.round((a.payment + 50) * 100) / 100);
  assert.equal(ls.paid, 3);
  assert.ok(Math.abs(ls.crd - (a.calc[2] + b.calc[2])) < 0.01);
  assert.equal(M.loanStatus({ parts: [a, b] }, "2046-12-10").crd, 0);
});
