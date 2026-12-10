// Catégories et règles de classement de départ (reprises de Carnet)

export const SAV_KW = ["LIVRET", "LIVRET A", "LDDS", "LEP", "LIVRET JEUNE", "PEL", "CEL", "ASSURANCE VIE", "PEA", "EPARGNE"];
export const SPORT_KW = ["SPORT", "SPORTS", "DECATHLON", "INTERSPORT", "GO SPORT", "SPORT 2000", "BASIC FIT", "BASIC-FIT",
  "FITNESS", "FITNESS PARK", "KEEP COOL", "NEONESS", "ON AIR", "ORANGE BLEUE", "CROSSFIT", "PISCINE", "ESCALADE",
  "ARKOSE", "CLIMB UP", "TENNIS", "PADEL", "GOLF", "YOGA", "PILATES", "UCPA", "STRAVA", "MARATHON", "TRAIL", "SKI"];
export const DD_KW = ["DEBIT DIFFERE", "CARTE DIFFERE", "DIFFERE CARTE", "CB DIFFERE", "RELEVE CARTE", "RELEVE CB",
  "TOTAL CARTE", "ARRETE CARTE", "DEBIT MENSUEL CARTE", "DEPENSES CARTE"];

export const SAVE_REAL = ["epargne", "placements"];

const CATS = [
  ["courses", "Courses", "#34A853"], ["logement", "Logement", "#5E6AD2"], ["energie", "Énergie et eau", "#E0A100"],
  ["transport", "Transport", "#1E9BB5"], ["abonnements", "Abonnements", "#8E5CD9"], ["sante", "Santé", "#3D8BEA"],
  ["sport", "Sport", "#F08A24"], ["sorties", "Restos et sorties", "#E0567F"], ["shopping", "Shopping", "#A0724F"],
  ["assurances", "Assurances", "#6F9A35"], ["impots", "Impôts", "#7B8A90"], ["retraits", "Retraits", "#A8925A"],
  ["credit", "Crédit immo", "#4A5E8C"], ["versjoint", "Versement compte joint", "#2FA39A"], ["epargne", "Épargne", "#2F7DB0"], ["dd", "Total carte différée", "#9A8F80"],
  ["interne", "Virements entre mes comptes", "#9AA1A6"], ["revenus", "Revenus", "#1F8A5B"], ["autre", "Non classé", "#8E8E93"],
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
  revenus: ["SALAIRE", "PAIE", "CAF", "FRANCE TRAVAIL", "POLE EMPLOI"],
};

export function defaultCategories() {
  return CATS.map(([id, name, color]) => ({ id, name, color, budget: 0 }));
}

export function defaultRules() {
  const order = ["sorties", "courses", "logement", "energie", "transport", "abonnements", "sante", "shopping",
    "assurances", "impots", "retraits", "versjoint", "credit", "epargne", "revenus"];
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
  emerick: { name: "Émerick", features: { patrimoine: true, credit: true, invest: true, joint: true } },
  anais: { name: "Anaïs", features: { patrimoine: false, credit: false, invest: false, joint: true } },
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
    updated: 0,
  };
}
