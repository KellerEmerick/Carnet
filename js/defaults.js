// Catégories et règles de classement de départ (reprises de Carnet)

export const SAV_KW = ["LIVRET", "LIVRET A", "LDDS", "LEP", "LIVRET JEUNE", "PEL", "CEL", "ASSURANCE VIE", "PEA", "EPARGNE"];
export const SPORT_KW = ["EKOSPORT", "ALLTRICKS", "NJUKO", "ROCKTHESPORT", "SPORT", "SPORTS", "DECATHLON", "INTERSPORT", "GO SPORT", "SPORT 2000", "BASIC FIT", "BASIC-FIT",
  "FITNESS", "FITNESS PARK", "KEEP COOL", "NEONESS", "ON AIR", "ORANGE BLEUE", "CROSSFIT", "PISCINE", "ESCALADE",
  "ARKOSE", "CLIMB UP", "TENNIS", "PADEL", "GOLF", "YOGA", "PILATES", "UCPA", "STRAVA", "MARATHON", "TRAIL", "SKI"];
export const DD_KW = ["DEBIT DIFFERE", "CARTE DIFFERE", "DIFFERE CARTE", "CB DIFFERE", "RELEVE CARTE", "RELEVE CB",
  "TOTAL CARTE", "ARRETE CARTE", "DEBIT MENSUEL CARTE", "DEPENSES CARTE"];

export const SAVE_REAL = ["epargne", "placements"];
/** Ni dépense ni revenu : argent qui bouge entre mes comptes ou d'une devise à l'autre. */
export const NEUTRAL = ["interne", "change"];
/** Dépenses exceptionnelles : comptent dans le solde, pas dans les dépenses de vie. */
export const EXCEPTIONAL = ["exceptionnel"];

const CATS = [
  ["courses", "Courses", "#33A46E", "cart"], ["sorties", "Restos et sorties", "#D05C69", "fork"], ["transport", "Transport", "#3490BD", "car"],
  ["shopping", "Shopping", "#DA8A34", "bag"], ["sante", "Santé", "#D24F36", "heart"], ["sport", "Sport", "#22A59B", "dumbbell"],
  ["logement", "Logement", "#656AAD", "house"], ["abonnements", "Abonnements", "#8965B6", "play"], ["energie", "Énergie et eau", "#D29D35", "bolt"],
  ["voyages", "Voyages et vacances", "#77BBD5", "plane"], ["loisirs", "Loisirs et culture", "#795F9B", "ticket"],
  ["maison", "Maison et bricolage", "#C7A27C", "sofa"], ["voiture", "Entretien voiture", "#2C3E50", "wrench"],
  ["beaute", "Coiffure et beauté", "#E07E63", "sparkle"], ["cadeaux", "Cadeaux", "#D05062", "gift"],
  ["enfants", "Enfants", "#E2B941", "baby"], ["animaux", "Animaux", "#8EBA53", "paw"],
  ["education", "Études et formation", "#2A557C", "grad"], ["jeux", "Jeux et paris", "#4A7E64", "dice"],
  ["dons", "Dons", "#CB637A", "handheart"],
  ["exceptionnel", "Exceptionnel (notaire, travaux…)", "#8772C8", "star"],
  ["assurances", "Assurances", "#5E7387", "shield"], ["impots", "Impôts", "#7C7C84", "doc"], ["retraits", "Retraits", "#B0794B", "cash"],
  ["virements", "Virements", "#77BBD5", "swap"], ["wero", "Wero", "#E2B941", "phone"],
  ["frais", "Frais bancaires", "#8E7F6F", "bank"], ["change", "Change de devise", "#58BAB1", "currency"],
  ["versjoint", "Versement compte joint", "#22A59B", "swap"], ["credit", "Crédit immo", "#374E76", "key"],
  ["epargne", "Épargne", "#0990A1", "coins"], ["dd", "Total carte différée", "#9A8F80", "card"],
  ["interne", "Entre mes comptes", "#8E8E93", "swap"], ["revenus", "Salaire", "#289B69", "in"], ["aides", "Autres revenus (CAF…)", "#33A194", "gift"],
  ["autre", "Non classé", "#A2A2A8", "dots"],
];

const R = {
  // gros achats ponctuels : pas des dépenses de vie (sortis des moyennes et des budgets)
  exceptionnel: ["NOTAIRE", "NOTAIRES", "NOTARIAL", "NOTARIALE", "OFFICE NOTARIAL", "ETUDE NOTARIALE", "FRAIS D'ACTE", "DROITS DE MUTATION"],
  sorties: ["UBER EATS", "DELIVEROO", "JUST EAT", "RESTAURANT", "RESTO", "MCDONALD", "MCDONALDS", "MC DONALD", "BURGER KING",
    "KFC", "AUTOGRILL", "BRASSERIE", "CAFE", "SUSHI", "PIZZA", "PIZZERIA", "CINEMA", "PATHE", "UGC", "BAR"],
  courses: ["CARREFOUR", "LECLERC", "AUCHAN", "LIDL", "INTERMARCHE", "MONOPRIX", "FRANPRIX", "CASINO", "SUPER U", "HYPER U",
    "U EXPRESS", "ALDI", "NETTO", "BILLA", "PICARD", "BIOCOOP", "GRAND FRAIS", "CORA", "SPAR", "BOULANGERIE", "NATURALIA"],
  logement: ["LOYER", "SYNDIC", "FONCIA", "NEXITY"],
  energie: ["EDF", "ENGIE", "VEOLIA", "SUEZ", "SAUR", "EAU", "TOTALENERGIES ELEC"],
  transport: ["SNCF", "RATP", "NAVIGO", "PEAGE", "AUTOROUTE", "VINCI", "ESSO", "TOTAL", "TOTALENERGIES", "SHELL", "AVIA",
    "BLABLACAR", "UBER", "PARKING", "INDIGO"],
  abonnements: ["NETFLIX", "SPOTIFY", "DEEZER", "CANAL", "DISNEY", "AMAZON PRIME", "APPLE.COM", "FREE MOBILE", "FREE TELECOM",
    "ORANGE", "SFR", "BOUYGUES", "SOSH", "RED BY SFR"],
  sante: ["PHARMACIE", "MEDECIN", "DOCTEUR", "DENTISTE", "LABORATOIRE", "CPAM", "MUTUELLE", "OPTIC", "OPTICIEN", "HOPITAL",
    "CLINIQUE", "DOCTOLIB"],
  shopping: ["AMAZON", "FNAC", "DARTY", "IKEA", "LEROY MERLIN", "CASTORAMA", "ZARA", "H&M", "KIABI", "CDISCOUNT", "ACTION",
    "PRIMARK", "SEPHORA", "VINTED", "LEBONCOIN", "TEMU", "SHEIN", "STOCKX", "ZALANDO", "ARC'TERYX", "THE NORTH FACE", "SAMSUNG", "ALIEXPRESS"],
  assurances: ["ASSURANCE", "AXA", "MAIF", "MACIF", "MATMUT", "MAAF", "GMF", "ALLIANZ", "GROUPAMA"],
  impots: ["TRESORERIE", "DGFIP", "IMPOT", "IMPOTS", "TRESOR PUBLIC", "AMENDE", "ANTAI"],
  retraits: ["RETRAIT", "DAB"],
  versjoint: ["COMPTE JOINT", "CPTE JOINT", "CJ COURSES"],
  credit: ["ECHEANCE PRET", "ECH PRET", "REMBOURSEMENT PRET", "PRET IMMO"],
  epargne: ["LIVRET A", "LDDS", "EPARGNE"],
  revenus: ["SALAIRE", "PAIE"],
  change: ["EXCHANGED TO", "EXCHANGE TO", "EXCHANGED FROM", "CHANGE EN", "CHANGE VERS", "ECHANGE EN", "ECHANGE VERS", "ECHANGE CONTRE",
    "ECHANGE DE DEVISES", "CHANGE DE DEVISES", "CONVERSION", "BUREAU DE CHANGE", "CHANGE DEVISE"],
  voyages: ["AIRBNB", "BOOKING", "HOTEL", "HOTELS", "EXPEDIA", "RYANAIR", "EASYJET", "AIR FRANCE", "TRANSAVIA", "VUELING", "VOLOTEA",
    "LASTMINUTE", "ABRITEL", "CLUB MED", "OPODO", "CAMPING", "GITE", "IBIS", "CAMPANILE", "B&B HOTEL", "TRIVAGO", "EDREAMS", "GOTOGATE", "GO TO GATE"],
  loisirs: ["TICKETMASTER", "FNAC SPECTACLES", "BILLETTERIE", "CULTURA", "MUSEE", "CONCERT", "THEATRE", "BOWLING", "DISNEYLAND",
    "PUY DU FOU", "PARC ASTERIX", "ESCAPE", "LASER GAME", "KARTING", "SEETICKETS", "SHOTGUN", "FESTIVAL"],
  maison: ["LEROY MERLIN", "CASTORAMA", "BRICO DEPOT", "BRICOMARCHE", "MR BRICOLAGE", "IKEA", "CONFORAMA", "MAISONS DU MONDE",
    "GIFI", "JARDILAND", "TRUFFAUT", "BOULANGER", "LA FOIR FOUILLE", "HEMA", "ALINEA"],
  voiture: ["GARAGE", "NORAUTO", "FEU VERT", "MIDAS", "SPEEDY", "CONTROLE TECHNIQUE", "CARGLASS", "POINT S", "EUROMASTER",
    "ELEPHANT BLEU", "LAVAGE", "DEPANNAGE", "PNEU", "PNEUS"],
  beaute: ["COIFFEUR", "COIFFURE", "BARBIER", "BARBER", "ESTHETIQUE", "INSTITUT", "ONGLES", "NOCIBE", "MARIONNAUD", "YVES ROCHER",
    "SEPHORA", "KIKO", "LUSH"],
  cadeaux: ["CADEAU", "SMARTBOX", "WONDERBOX", "INTERFLORA", "FLEURISTE", "AQUARELLE", "LEETCHI", "CAGNOTTE"],
  enfants: ["CRECHE", "NOUNOU", "PAJEMPLOI", "KING JOUET", "JOUE CLUB", "OKAIDI", "VERTBAUDET", "CANTINE", "AUBERT", "CYRILLUS",
    "JACADI", "SERGENT MAJOR"],
  animaux: ["VETERINAIRE", "VETO", "ANIMALERIE", "MAXI ZOO", "ZOOPLUS", "WANIMO", "TOM&CO", "CROQUETTES"],
  education: ["ECOLE", "UNIVERSITE", "FORMATION", "UDEMY", "COURSERA", "CNED", "SCOLARITE", "CROUS", "AUTO ECOLE", "AUTO-ECOLE",
    "LIBRAIRIE", "OPENCLASSROOMS"],
  jeux: ["FDJ", "PMU", "BETCLIC", "WINAMAX", "UNIBET", "PARIONS SPORT", "LOTO", "STEAM", "PLAYSTATION", "NINTENDO", "XBOX", "INSTANT GAMING"],
  dons: ["DONATION", "RESTOS DU COEUR", "CROIX ROUGE", "UNICEF", "SECOURS POPULAIRE", "SECOURS CATHOLIQUE", "WWF", "MEDECINS SANS FRONTIERES",
    "HELLOASSO", "TELETHON"],
  frais: ["FRAIS", "COMMISSION", "COTISATION CARTE", "COTIS CARTE", "COTISATION", "AGIOS", "INTERETS DEBITEURS", "OFFRE GROUPEE",
    "FORFAIT COMPTE", "PLAN FEE", "FEE", "TENUE DE COMPTE"],
  wero: ["WERO", "PAYLIB"],
  virements: ["VIR INST", "VIR SEPA", "VIREMENT SEPA", "VIREMENT INSTANTANE", "VIREMENT A", "VIREMENT DE", "VIREMENT POUR", "VIREMENT EMIS", "VIREMENT RECU", "VIR RECU", "VIR EMIS", "VIRT"],
  aides: ["CAF", "C.A.F", "ALLOCATION", "ALLOCATIONS FAMILIALES", "PRIME ACTIVITE", "FRANCE TRAVAIL", "POLE EMPLOI", "APL", "MSA"],
};

export function defaultCategories() {
  return CATS.map(([id, name, color, icon]) => ({ id, name, color, icon, budget: 0 }));
}

export const NEW_CATS_017 = ["change", "voyages", "loisirs", "maison", "voiture", "beaute", "cadeaux", "enfants", "animaux", "education", "jeux", "dons", "frais"];
export const ruleKw = R;
/** Mouvements entre ses propres comptes / poches (Revolut…) : prioritaires sur tout le reste. */
export const MOVE_RULES = [
  ["SUR LA POCKET", "epargne"], ["RETRAIT DEPUIS UNE POCKET", "epargne"], ["DEPUIS LA POCKET", "epargne"], ["SAVINGS VAULT", "epargne"],
  ["FROM FLEXIBLE ACCOUNT", "epargne"], ["VERS LE COMPTE D'INVESTISSEMENT", "epargne"], ["DU COMPTE D'INVESTISSEMENT", "epargne"],
  ["REVOLUT DIGITAL ASSETS", "epargne"], ["RECHARGE SUR APPLE PAY", "interne"], ["RECHARGE VIA", "interne"], ["CB REVOLUT", "interne"], ["VIREMENT INTERNE", "interne"], ["VIR INTERNE", "interne"], ["FLEXIBLE CASH FUNDS", "epargne"], ["COINBASE", "epargne"],
  // argent qui change de devise ou passe par une poche en dollars : pas une dépense
  ["A PARTIR DE USD", "change"], ["USD FLEXIBLE", "epargne"], ["TO USD", "change"], ["VERS USD", "change"],
];
export function defaultRules() {
  const order = ["exceptionnel", "wero", "change", "voyages", "loisirs", "maison", "voiture", "beaute", "cadeaux", "enfants", "animaux", "education", "jeux", "dons",
    "sorties", "courses", "logement", "energie", "transport", "abonnements", "sante", "shopping",
    "assurances", "impots", "retraits", "versjoint", "credit", "epargne", "aides", "revenus", "frais", "virements"];
  const rules = MOVE_RULES.map(([kw, cat]) => ({ kw, cat }));
  for (const k of SPORT_KW) rules.push({ kw: k, cat: "sport" });
  for (const k of SAV_KW) rules.push({ kw: k, cat: "epargne" });
  for (const k of DD_KW) rules.push({ kw: k, cat: "dd" });
  // Les règles de départ passent après les SPORT/épargne ; l'ordre de Carnet est conservé.
  for (const c of order) for (const k of R[c]) rules.push({ kw: k, cat: c });
  return rules;
}

/** Profils : chacun son téléphone, ses données et ses fonctions. */
export const PROFILES = {
  emerick: { name: "Emerick", features: { patrimoine: true, credit: true, invest: true, joint: true, primes: true } },
  anais: { name: "Anaïs", features: { patrimoine: false, credit: false, invest: false, joint: true, primes: false } },
};

export const ACCOUNT_TYPES = {
  courant: { label: "Compte courant", group: "Comptes" },
  joint: { label: "Compte joint", group: "Comptes" },
  livret: { label: "Livret / épargne", group: "Épargne" },
  especes: { label: "Espèces", group: "Épargne" },
  invest: { label: "Actions et placements", group: "Placements" },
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
    joint: { budget: 300 },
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
