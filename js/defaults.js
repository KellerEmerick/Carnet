// Catégories et règles de classement de départ (reprises de Carnet)

export const SAV_KW = ["LIVRET", "LIVRET A", "LDDS", "LEP", "LIVRET JEUNE", "PEL", "CEL", "ASSURANCE VIE", "PEA", "EPARGNE"];
export const SPORT_KW = ["SPORT", "SPORTS", "DECATHLON", "INTERSPORT", "GO SPORT", "SPORT 2000", "BASIC FIT", "BASIC-FIT",
  "FITNESS", "FITNESS PARK", "KEEP COOL", "NEONESS", "ON AIR", "ORANGE BLEUE", "CROSSFIT", "PISCINE", "ESCALADE",
  "ARKOSE", "CLIMB UP", "TENNIS", "PADEL", "GOLF", "YOGA", "PILATES", "UCPA", "STRAVA", "MARATHON", "TRAIL", "SKI"];
export const DD_KW = ["DEBIT DIFFERE", "CARTE DIFFERE", "DIFFERE CARTE", "CB DIFFERE", "RELEVE CARTE", "RELEVE CB",
  "TOTAL CARTE", "ARRETE CARTE", "DEBIT MENSUEL CARTE", "DEPENSES CARTE"];

export const SAVE_REAL = ["epargne", "placements"];

const CATS = [
  ["courses", "Courses", "#2DB24F", "cart"], ["sorties", "Restos et sorties", "#F2386B", "fork"], ["transport", "Transport", "#1A9BD8", "car"],
  ["shopping", "Shopping", "#F08C00", "bag"], ["sante", "Santé", "#E8423A", "heart"], ["sport", "Sport", "#00A89D", "dumbbell"],
  ["logement", "Logement", "#5856D6", "house"], ["abonnements", "Abonnements", "#A84FE0", "play"], ["energie", "Énergie et eau", "#D99A00", "bolt"],
  ["assurances", "Assurances", "#5E7387", "shield"], ["impots", "Impôts", "#7C7C84", "doc"], ["retraits", "Retraits", "#B07A45", "cash"],
  ["versjoint", "Versement compte joint", "#00A89D", "swap"], ["credit", "Crédit immo", "#34407A", "key"],
  ["epargne", "Épargne", "#0A7AFF", "coins"], ["dd", "Total carte différée", "#9A8F80", "card"],
  ["interne", "Entre mes comptes", "#8E8E93", "swap"], ["revenus", "Salaire", "#1F9D45", "in"], ["aides", "Autres revenus (CAF…)", "#2FA39A", "gift"],
  ["autre", "Non classé", "#A2A2A8", "dots"],
];

const R = {
  sorties: ["UBER EATS", "DELIVEROO", "JUST EAT", "RESTAURANT", "RESTO", "MCDONALD", "MCDONALDS", "MC DONALD", "BURGER KING",
    "KFC", "BRASSERIE", "CAFE", "SUSHI", "PIZZA", "PIZZERIA", "CINEMA", "PATHE", "UGC", "BAR"],
  courses: ["CARREFOUR", "LECLERC", "AUCHAN", "LIDL", "INTERMARCHE", "MONOPRIX", "FRANPRIX", "CASINO", "SUPER U", "HYPER U",
    "U EXPRESS", "ALDI", "NETTO", "PICARD", "BIOCOOP", "GRAND FRAIS", "CORA", "SPAR", "BOULANGERIE", "NATURALIA"],
  logement: ["LOYER", "SYNDIC", "FONCIA", "NEXITY"],
  energie: ["EDF", "ENGIE", "VEOLIA", "SUEZ", "SAUR", "EAU", "TOTALENERGIES ELEC"],
  transport: ["SNCF", "RATP", "NAVIGO", "PEAGE", "AUTOROUTE", "VINCI", "ESSO", "TOTAL", "TOTALENERGIES", "SHELL", "AVIA",
    "BLABLACAR", "UBER", "PARKING", "INDIGO"],
  abonnements: ["NETFLIX", "SPOTIFY", "DEEZER", "CANAL", "DISNEY", "AMAZON PRIME", "APPLE.COM", "FREE MOBILE", "FREE TELECOM",
    "ORANGE", "SFR", "BOUYGUES", "SOSH", "RED BY SFR"],
  sante: ["PHARMACIE", "MEDECIN", "DOCTEUR", "DENTISTE", "LABORATOIRE", "CPAM", "MUTUELLE", "OPTIC", "OPTICIEN", "HOPITAL",
    "CLINIQUE", "DOCTOLIB"],
  shopping: ["AMAZON", "FNAC", "DARTY", "IKEA", "LEROY MERLIN", "CASTORAMA", "ZARA", "H&M", "KIABI", "CDISCOUNT", "ACTION",
    "PRIMARK", "SEPHORA"],
  assurances: ["ASSURANCE", "AXA", "MAIF", "MACIF", "MATMUT", "MAAF", "GMF", "ALLIANZ", "GROUPAMA"],
  impots: ["DGFIP", "IMPOT", "IMPOTS", "TRESOR PUBLIC", "AMENDE", "ANTAI"],
  retraits: ["RETRAIT", "DAB"],
  versjoint: ["COMPTE JOINT", "CPTE JOINT", "CJ COURSES"],
  credit: ["ECHEANCE PRET", "ECH PRET", "REMBOURSEMENT PRET", "PRET IMMO"],
  epargne: ["LIVRET A", "LDDS", "EPARGNE"],
  revenus: ["SALAIRE", "PAIE"],
  aides: ["CAF", "C.A.F", "ALLOCATION", "ALLOCATIONS FAMILIALES", "PRIME ACTIVITE", "FRANCE TRAVAIL", "POLE EMPLOI", "APL", "MSA"],
};

export function defaultCategories() {
  return CATS.map(([id, name, color, icon]) => ({ id, name, color, icon, budget: 0 }));
}

export function defaultRules() {
  const order = ["sorties", "courses", "logement", "energie", "transport", "abonnements", "sante", "shopping",
    "assurances", "impots", "retraits", "versjoint", "credit", "epargne", "aides", "revenus"];
  const rules = [];
  for (const k of SPORT_KW) rules.push({ kw: k, cat: "sport" });
  for (const k of SAV_KW) rules.push({ kw: k, cat: "epargne" });
  for (const k of DD_KW) rules.push({ kw: k, cat: "dd" });
  // Les règles de départ passent après les SPORT/épargne ; l'ordre de Carnet est conservé.
  for (const c of order) for (const k of R[c]) rules.push({ kw: k, cat: c });
  return rules;
}

/** Profils : chacun son téléphone, ses données et ses fonctions. */
export const PROFILES = {
  emerick: { name: "Émerick", features: { patrimoine: true, credit: true, invest: true, joint: true, primes: true } },
  anais: { name: "Anaïs", features: { patrimoine: false, credit: false, invest: false, joint: true, primes: false } },
};

export const ACCOUNT_TYPES = {
  courant: { label: "Compte courant", group: "Comptes" },
  joint: { label: "Compte joint", group: "Comptes" },
  livret: { label: "Livret / épargne", group: "Épargne" },
  invest: { label: "Investissements", group: "Placements" },
  credit: { label: "Crédit", group: "Dettes" },
};

export function emptyState() {
  return {
    v: 1,
    profile: null,               // "emerick" | "anais"
    features: {},
    pay: { mode: "auto", day: 28, kw: "" }, // auto = paie repérée dans le relevé · fixe = même jour chaque mois · mois = calendaire
    accounts: [],                // {id, name, type, bank, match:[...], anchor:{date, bal}}
    tx: [],                      // {id, acc, d, l, a, c, m?, src: "import"|"main"|"applepay", planned?}
    planned: [],                 // dépenses prévues : {id, d, l, a, c}
    categories: defaultCategories(),
    rules: defaultRules(),
    fixed: { ignore: [] },
    joint: { budget: 150 },
    positions: [],               // investissements : {id, acc, name, symbol, qty, pru, price, priceDate}
    patrimoine: {},              // {accId: {"2026-11": solde}}
    applePaySeen: [],            // identifiants des paiements déjà récupérés
    priceApi: { key: "" },
    primes: [],                  // {id, month: "2026-11", brut, net}
    primeRates: { cotis: 22, pas: 0 }, // % de cotisations et de prélèvement à la source
    goals: [],                   // objectifs : {id, name, target, saved, date, color, icon}
    reimb: [],                   // remboursements attendus : {id, l, a, d, from, txId?, doneTx?, done}
    reminderDay: 5,              // rappel d'import (jour du mois)
    privacy: false,              // mode discret
    bilanSeen: "",               // dernière période dont le bilan a été vu
    subsAck: {},                 // alertes d'abonnements déjà vues
    mainBank: "",                // banque principale (celle de la paie)
    classifySkip: {},            // commerçants à laisser en « Non classé » sans redemander
    history: {},
    updated: 0,
  };
}
