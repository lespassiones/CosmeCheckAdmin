/**
 * Page « Nouvelle offre » : avant contre maintenant, et ce qu'on a le droit d'en
 * conclure. Tout est pur ici (aucune lecture), la lecture est dans
 * `lib/queries/offer.ts`.
 *
 * Les évènements, les buts et les alertes viennent de `MESURE.md` (chantier du
 * 31/12/2026). Une petite règle domine tout le reste : tant qu'il n'y a pas assez
 * de monde, la page dit « Trop tôt », jamais un bon ou un mauvais signe.
 */

/** `n` personnes sur `of`. */
export type Share = { n: number; of: number };

/** Une période, en totaux. `null` : pas mesuré à ce moment-là. */
export type Snapshot = {
  arrivals: number;
  /** Personnes à chaque grande étape. */
  scan: number;
  verdict: number;
  agreed: number | null;
  compat: number;
  alternative: number | null;
  paywall: number;
  arrivalBuys: number;
  arrivalPurchases: number;
  /** Médiane, en secondes, entre l'arrivée et le verdict, et combien de personnes chronométrées. */
  verdictSeconds: number | null;
  timed: number;
  /** Accord santé donné, parmi celles qui voient l'écran. */
  consent: Share;
  /** Partout dans l'appli, anciens comptes compris. */
  buyTap: Share;
  sheetClosed: Share;
  lockTap: Share | null;
  accounts: Share;
  actedInWeek: Share;
  reopened: Share;
  afterLimit: Share;
  purchases: number;
};

/**
 * Point de départ, figé le 31/12/2026 à 23 h 50 : ces chiffres ne bougent plus.
 * Parcours sans compte du 17 au 31/12/2026 (versions 1.0.9 et 1.0.10), sans
 * l'équipe, l'émulateur ni les robots des magasins. Les quatre lignes sur les
 * comptes : ceux ouverts du 24/10 au 12/12/2026, avec les mêmes durées de recul
 * qu'après.
 */
export const BEFORE: Snapshot = {
  arrivals: 30,
  scan: 19,
  verdict: 18,
  agreed: 14,
  compat: 15,
  alternative: null,
  paywall: 17,
  arrivalBuys: 6,
  arrivalPurchases: 0,
  verdictSeconds: 234,
  timed: 15,
  consent: { n: 14, of: 26 },
  buyTap: { n: 8, of: 22 },
  sheetClosed: { n: 6, of: 8 },
  lockTap: null,
  accounts: { n: 217, of: 469 },
  actedInWeek: { n: 120, of: 217 },
  reopened: { n: 36, of: 216 },
  afterLimit: { n: 18, of: 51 },
  purchases: 0,
};

/** Assez de monde pour qu'un évènement jamais reçu soit une panne, pas un hasard. */
export const ENOUGH_TO_NOTICE = 15;
/** À partir de là, zéro vente veut dire « moins bien qu'une appli gratuite ordinaire » (95 chances sur 100). */
export const ENOUGH_ARRIVALS = 141;
/** Part des installations qui paient en 35 jours dans une appli gratuite ordinaire (RevenueCat 2026, médiane). */
export const ORDINARY_RATE = 0.021;

export type State = "early" | "good" | "between" | "alert";
export type Row = {
  id: string;
  label: string;
  help: string;
  before: string;
  beforeDetail: string;
  now: string;
  nowDetail: string;
  goal: string;
  state: State;
  stateLabel: string;
  /** Quoi faire si l'alerte sonne. */
  action: string;
};

type Rule = {
  id: string;
  label: string;
  help: string;
  read: (s: Snapshot) => { value: number | null; n: number; detail: string };
  format: (v: number) => string;
  goal: string;
  isGood: (v: number) => boolean;
  isAlert: (v: number) => boolean;
  /** En dessous, on ne dit rien. */
  minimum: number;
  action: string;
};

/** Espaces insécables du français : un « : », un « % » ou un guillemet ne passe jamais seul à la ligne. */
export function fr(text: string): string {
  return text.replace(/ ([:;!?%»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
}

export function percent(s: Share): number | null {
  return s.of > 0 ? s.n / s.of : null;
}
export function formatPercent(v: number): string {
  return `${Math.round(v * 100)}\u00a0%`;
}
/** 234 devient « 3 min 54 ». */
export function formatSeconds(v: number): string {
  const s = Math.round(v);
  if (s < 60) return `${s}\u00a0s`;
  return `${Math.floor(s / 60)}\u00a0min\u00a0${String(s % 60).padStart(2, "0")}`;
}

const share = (pick: (s: Snapshot) => Share | null) => (s: Snapshot) => {
  const x = pick(s);
  return x ? { value: percent(x), n: x.of, detail: `${x.n} sur ${x.of}` } : { value: null, n: 0, detail: "pas mesuré" };
};

const RULES: Rule[] = [
  {
    id: "time",
    label: "Temps avant son premier résultat",
    help: "De l'arrivée au verdict de son premier produit, pour la moitié des gens. Plus c'est court, plus elle voit la valeur avant de se lasser.",
    read: (s) => ({ value: s.verdictSeconds, n: s.timed, detail: `${s.timed} personnes` }),
    format: formatSeconds,
    goal: "Moins de 2 min",
    isGood: (v) => v < 120,
    isAlert: (v) => v > 180,
    minimum: 15,
    action: "Retirer un écran de plus avant le scan",
  },
  {
    id: "verdict",
    label: "Voient leur verdict",
    help: "Sur toutes les arrivées, combien voient le résultat de leur premier produit.",
    read: share((s) => ({ n: s.verdict, of: s.arrivals })),
    format: formatPercent,
    goal: "65 % ou plus",
    isGood: (v) => v >= 0.65,
    isAlert: (v) => v < 0.45,
    minimum: 30,
    action: "La caméra arrive trop tôt : mettre « Je n'ai rien sous la main » en premier choix",
  },
  {
    id: "consent",
    label: "Donnent l'accord santé",
    help: "Sans lui, pas de score « pour toi » : on perd notre meilleur argument. L'écran vient maintenant après le verdict.",
    read: share((s) => s.consent),
    format: formatPercent,
    goal: "70 % ou plus",
    isGood: (v) => v >= 0.7,
    isAlert: (v) => v < 0.45,
    minimum: 25,
    action: "Revoir la phrase de l'écran, jamais la case ni « Passer »",
  },
  {
    id: "lock",
    label: "Touchent un morceau fermé",
    help: "Parmi celles qui en voient un. C'est la première envie de payer.",
    read: share((s) => s.lockTap),
    format: formatPercent,
    goal: "10 % ou plus",
    isGood: (v) => v >= 0.1,
    isAlert: (v) => v < 0.05,
    minimum: 50,
    action: "Changer sa phrase, ou le retirer (voir le tableau plus bas)",
  },
  {
    id: "buy",
    label: "Touchent « acheter » devant l'offre",
    help: "Avant, l'offre n'avait pas de sortie : certaines touchaient le bouton juste pour voir. Une petite baisse n'est pas une mauvaise nouvelle.",
    read: share((s) => s.buyTap),
    format: formatPercent,
    goal: "36 % ou plus",
    isGood: (v) => v >= 0.355,
    isAlert: (v) => v < 0.2,
    minimum: 25,
    action: "Changer le titre de l'offre la plus vue",
  },
  {
    id: "closed",
    label: "Ferment la fenêtre du magasin",
    help: "Elles ont touché « acheter », vu le prix dans la fenêtre d'Apple ou de Google, et refermé.",
    read: share((s) => s.sheetClosed),
    format: formatPercent,
    goal: "Moins de la moitié",
    isGood: (v) => v < 0.5,
    isAlert: (v) => v >= 0.75,
    minimum: 20,
    action: "Le prix fait reculer au dernier moment. À décider : le prix à l'année",
  },
  {
    id: "accounts",
    label: "Créent un compte",
    help: "Comptes ouverts pour 100 installations.",
    read: share((s) => s.accounts),
    format: formatPercent,
    goal: "55 % ou plus",
    isGood: (v) => v >= 0.55,
    isAlert: (v) => v < 0.35,
    minimum: 60,
    action: "L'écran après l'offre bloque",
  },
  {
    id: "acted",
    label: "Font quelque chose dans les 7 premiers jours",
    help: "Un scan, une analyse, une question à Perle, une promesse ou un ajout à la routine. Comptes ouverts depuis au moins 7 jours.",
    read: share((s) => s.actedInWeek),
    format: formatPercent,
    goal: "70 % ou plus",
    isGood: (v) => v >= 0.7,
    isAlert: (v) => v < 0.45,
    minimum: 60,
    action: "L'accueil ne donne pas la suite",
  },
  {
    id: "reopened",
    label: "Rouvrent l'appli la deuxième semaine",
    help: "Entre le 8e et le 14e jour. Comptes ouverts depuis au moins 14 jours. C'est la ligne qui dit si le gratuit est trop serré.",
    read: share((s) => s.reopened),
    format: formatPercent,
    goal: "17 % ou plus",
    isGood: (v) => v >= 0.165,
    isAlert: (v) => v <= 4 / 60,
    minimum: 60,
    action: "Remonter à 2 réponses par semaine (un réglage, sans nouvelle version)",
  },
  {
    id: "limit",
    label: "Continuent après la limite",
    help: "Plus de réponse gratuite, puis un produit vérifié ou un ajout à la routine un autre jour, dans les 14 jours.",
    read: share((s) => s.afterLimit),
    format: formatPercent,
    goal: "50 % ou plus",
    isGood: (v) => v >= 0.5,
    isAlert: (v) => v < 0.25,
    minimum: 30,
    action: "Le bilan ferme la porte au lieu de l'ouvrir",
  },
];

const STATE_LABEL: Record<Exclude<State, "early">, string> = { good: "Bon signe", between: "Entre les deux", alert: "Alerte" };

export function buildRows(before: Snapshot, after: Snapshot | null): Row[] {
  return RULES.map((r) => {
    const b = r.read(before);
    const a = after ? r.read(after) : null;
    const enough = a !== null && a.value !== null && a.n >= r.minimum;
    const state: State = !enough ? "early" : r.isGood(a.value!) ? "good" : r.isAlert(a.value!) ? "alert" : "between";
    return {
      id: r.id,
      label: fr(r.label),
      help: fr(r.help),
      before: b.value === null ? "Pas mesuré" : r.format(b.value),
      beforeDetail: b.value === null ? "" : b.detail,
      now: a === null || a.value === null ? "…" : r.format(a.value),
      nowDetail: a === null || a.value === null ? "" : a.detail,
      goal: fr(r.goal),
      state,
      stateLabel: state === "early" ? fr(`Trop tôt : ${a?.n ?? 0} sur ${r.minimum}`) : STATE_LABEL[state],
      action: fr(r.action),
    };
  });
}

export type Step = { id: string; label: string; before: number | null; now: number | null; beforeRate: number | null; nowRate: number | null };

/** Le chemin, en parts des arrivées. */
export function buildPath(before: Snapshot, after: Snapshot | null): Step[] {
  const steps: { id: string; label: string; pick: (s: Snapshot) => number | null }[] = [
    { id: "arrivals", label: "Arrivent", pick: (s) => s.arrivals },
    { id: "scan", label: "Arrivent au scan", pick: (s) => s.scan },
    { id: "verdict", label: "Voient leur verdict", pick: (s) => s.verdict },
    { id: "agreed", label: "Donnent l'accord santé", pick: (s) => s.agreed },
    { id: "compat", label: "Voient leur score", pick: (s) => s.compat },
    { id: "alternative", label: "Voient un remplaçant", pick: (s) => s.alternative },
    { id: "paywall", label: "Voient l'offre", pick: (s) => s.paywall },
    { id: "buys", label: "Touchent « acheter »", pick: (s) => s.arrivalBuys },
    { id: "purchases", label: "Commencent un essai ou paient", pick: (s) => s.arrivalPurchases },
  ];
  const rate = (s: Snapshot | null, v: number | null) => (s && v !== null && s.arrivals > 0 ? v / s.arrivals : null);
  return steps.map(({ id, label, pick }) => {
    const b = pick(before);
    const a = after ? pick(after) : null;
    return { id, label: fr(label), before: b, now: a, beforeRate: rate(before, b), nowRate: rate(after, a) };
  });
}

/** Une ligne par endroit d'où l'offre s'ouvre. Personnes, pas des clics. */
export type SourceRow = { source: string; locks: number; taps: number; offers: number; buys: number; purchases: number };
export const SOURCE_LABEL: Record<string, string> = {
  onboarding: "Fin du parcours",
  replacement: "Voir par quoi remplacer un produit",
  credits: "Plus de réponse gratuite",
  history: "« Lesquels sont faits pour toi ? »",
  compat: "Carte « pour toi » fermée",
  routine: "Remplacer la routine",
  goals: "Ses objectifs",
  goal_products: "Produits trouvés pour ses objectifs",
  coach: "Question à Perle",
  promise: "Promesse en détail",
  compare: "Comparer deux produits",
  return: "Retour après 7 jours",
  pill: "Pastille des réponses",
  profile: "Profil",
};

const DAY = 86_400_000;
export type Reading = { label: string; date: string | null; says: string; done: boolean; next: boolean };

/** Les rendez-vous : quoi regarder, et quand. */
export function buildReadings(day0: string | null, arrivals: number, now: Date): Reading[] {
  const at = (days: number) => (day0 ? new Date(new Date(day0).getTime() + days * DAY).toISOString() : null);
  const list = [
    { label: "2 jours après", date: at(2), says: "Tout arrive bien, personne n'est bloqué" },
    { label: "14 jours après", date: at(14), says: "Le temps avant le premier résultat, un gros départ sur un écran" },
    { label: "28 jours après", date: at(28), says: "L'accord santé, les morceaux fermés, le bouton d'achat" },
  ].map((r) => ({ ...r, done: r.date !== null && new Date(r.date) <= now }));
  const all = [...list, { label: `À ${ENOUGH_ARRIVALS} arrivées`, date: null, says: "Les ventes, les comptes, les retours", done: arrivals >= ENOUGH_ARRIVALS }];
  const next = day0 ? all.findIndex((r) => !r.done) : -1;
  return all.map((r, i) => ({ ...r, next: i === next }));
}

/**
 * La seule phrase sur les ventes que la page a le droit de dire. Elle ne compte
 * que les nouvelles arrivées : un ancien compte qui achète n'est pas une arrivée
 * que l'offre a convaincue.
 */
export function salesSentence(arrivals: number, arrivalPurchases: number): string {
  if (arrivals < ENOUGH_ARRIVALS) {
    return fr(`Trop tôt pour parler des ventes. Il faut ${ENOUGH_ARRIVALS} arrivées : avant, une vente ou zéro ne prouve rien.`);
  }
  const ordinary = "Une appli gratuite ordinaire en fait payer 2,1 % en 35 jours.";
  if (arrivalPurchases === 0) return fr(`${ordinary} On vend moins bien : revoir l'offre et le prix, plus les écrans.`);
  const rate = ((arrivalPurchases / arrivals) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
  return fr(`${rate} % des arrivées, essais compris. ${ordinary}`);
}

/** Ce que les arrivées permettent d'espérer, d'après les deux dernières semaines finies. */
export function arrivalsSentence(weeks: { people: number }[]): string {
  const done = weeks.slice(0, -1).slice(-2);
  const perWeek = Math.round(done.reduce((t, w) => t + w.people, 0) / Math.max(done.length, 1));
  const sales = Math.round(((perWeek * 52) / 12) * ORDINARY_RATE);
  const makes = sales < 1 ? "moins d'une vente" : `environ ${sales} ${sales > 1 ? "ventes" : "vente"}`;
  return fr(`À ${perWeek} installations par semaine, une appli gratuite ordinaire fait ${makes} par mois. Faire venir du monde compte autant que tout ce qu'il y a au-dessus.`);
}
