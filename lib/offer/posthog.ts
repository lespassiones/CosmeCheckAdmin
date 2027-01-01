/**
 * Lecture de PostHog pour la page « Nouvelle offre », en totaux seulement.
 *
 * Trois règles :
 *   - jamais une ligne par personne : chaque requête rend des comptes ou une médiane ;
 *   - l'équipe, l'émulateur et les robots des magasins sont écartés partout ;
 *   - une période se choisit par `offer` (posé par l'appli sur chaque évènement),
 *     pas par le numéro de version : une mise à jour à distance ne le change pas.
 *
 * `Application Installed` et `Application Opened` partent avant que l'appli ait
 * pu poser quoi que ce soit : on les lit par date, jamais par `offer`.
 */
import type { SourceRow } from "./report";

export type Ask = (query: string) => Promise<Record<string, unknown>[]>;

/** `offer: null` = avant la nouvelle offre. Sert à rejouer le point de départ et à vérifier les requêtes. */
export type Scope = { offer: number | null; since: string; until: string | null; team: readonly string[] };

const UUID = /^[0-9a-f-]{36}$/;
const day = (iso: string) => new Date(iso).toISOString().slice(0, 19).replace("T", " ");

/**
 * L'émulateur se déclare, mais un Honor 8X se déclare aussi : sur Android il faut en plus le nom d'un émulateur
 * (même règle que `lib/reporting/trial.ts` dans l'appli). Les robots de Google et d'Apple ont un réseau à Chicago
 * et un téléphone réglé ailleurs. Les examinateurs d'Apple se connectent de Cupertino et de deux villes voisines :
 * 20 iPhone en 120 jours, aucun achat. Le 01/01/2027, l'un d'eux fixait le jour J avant toute vraie personne.
 */
const REAL = `not (coalesce(toString(properties.$is_emulator), 'false') = 'true'
    and (toString(properties.$os_name) != 'Android' or match(coalesce(toString(properties.$device_name), ''), '(?i)sdk_gphone|google_sdk|sdk built for|emulator')))
  and not (properties.$geoip_time_zone = 'America/Chicago' and properties.$timezone != 'America/Chicago')
  and not (toString(properties.$os_name) != 'Android' and coalesce(toString(properties.$geoip_city_name), '') in ('Cupertino', 'Sunnyvale', 'San Jose'))`;

function where(s: Scope, { byOffer = true } = {}): string {
  const team = s.team.filter((id) => UUID.test(id)).map((id) => `'${id}'`).join(", ");
  return [
    `timestamp >= toDateTime('${day(s.since)}', 'UTC')`,
    s.until ? `timestamp < toDateTime('${day(s.until)}', 'UTC')` : "",
    byOffer && s.offer !== null ? `toString(properties.offer) = '${Number(s.offer)}'` : "",
    byOffer && s.offer === null ? "properties.offer is null" : "",
    REAL,
    team ? `person_id not in (select person_id from events where distinct_id in (${team}))` : "",
  ]
    .filter(Boolean)
    .join("\n  and ");
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Premier écran vu avec la nouvelle offre par une vraie personne : le jour J. `null` : pas encore sortie. */
export async function readDay0(ask: Ask, s: Scope): Promise<string | null> {
  const [row] = await ask(`select count() as n, toString(toTimeZone(min(timestamp), 'UTC')) as first
from events where event = 'onboarding_step_viewed' and ${where(s)}`);
  if (!row || num(row.n) === 0) return null;
  return new Date(`${String(row.first).slice(0, 19).replace(" ", "T")}Z`).toISOString();
}

export type Path = {
  arrivals: number;
  steps: Record<string, number>;
  verdictSeconds: number | null;
  timed: number;
  /** Ont répondu à l'accord santé, oui ou non. Zéro : l'appli n'envoie pas la réponse. */
  answered: number;
  agreed: number;
  offers: number;
  buys: number;
  closed: number;
  locks: number;
  taps: number;
  arrivalBuys: number;
  arrivalPurchases: number;
  purchases: number;
};

/** Le parcours et l'achat. Chaque nombre est un nombre de personnes. */
export async function readPath(ask: Ask, s: Scope): Promise<Path> {
  const [steps, [p]] = await Promise.all([
    ask(`select toString(properties.step) as step, uniq(person_id) as people
from events where event = 'onboarding_step_viewed' and properties.mode = 'guest' and ${where(s)} group by step`),
    ask(`with p as (
  select person_id,
    minIf(timestamp, event = 'onboarding_step_viewed' and properties.step = 'hook1' and properties.mode = 'guest') as t0,
    minIf(timestamp, event = 'onboarding_step_viewed' and properties.step = 'verdict' and properties.mode = 'guest') as tv,
    countIf(event = 'consent_answered') as answered,
    countIf(event = 'consent_answered' and toString(properties.granted) = 'true') as agreed,
    countIf(event = 'paywall_viewed') as offers,
    countIf(event = 'checkout_started') as buys,
    countIf(event = 'checkout_cancelled') as closed,
    countIf(event = 'lock_viewed') as locks,
    countIf(event = 'lock_tapped') as taps,
    countIf(event = 'purchase_completed') as purchases
  from events where event in ('onboarding_step_viewed', 'consent_answered', 'paywall_viewed', 'checkout_started', 'checkout_cancelled', 'lock_viewed', 'lock_tapped', 'purchase_completed')
    and ${where(s)}
  group by person_id
), q as (
  select *, toYear(t0) > 2000 as arrived,
    toYear(t0) > 2000 and toYear(tv) > 2000 and dateDiff('second', t0, tv) between 1 and 3600 as timed,
    dateDiff('second', t0, tv) as seconds
  from p
)
select countIf(arrived) as n_arrivals, countIf(timed) as n_timed, quantileIf(0.5)(seconds, timed) as median_seconds,
  countIf(answered > 0) as n_answered, countIf(agreed > 0) as n_agreed, countIf(offers > 0) as n_offers, countIf(buys > 0) as n_buys,
  countIf(buys > 0 and closed > 0) as n_closed, countIf(locks > 0) as n_locks, countIf(taps > 0) as n_taps,
  countIf(arrived and buys > 0) as n_arrival_buys, countIf(arrived and purchases > 0) as n_arrival_purchases,
  countIf(purchases > 0) as n_purchases
from q`),
  ]);
  const byStep: Record<string, number> = {};
  for (const r of steps) byStep[String(r.step)] = num(r.people);
  return {
    arrivals: num(p?.n_arrivals),
    steps: byStep,
    verdictSeconds: num(p?.n_timed) > 0 ? num(p?.median_seconds) : null,
    timed: num(p?.n_timed),
    answered: num(p?.n_answered),
    agreed: num(p?.n_agreed),
    offers: num(p?.n_offers),
    buys: num(p?.n_buys),
    closed: num(p?.n_closed),
    locks: num(p?.n_locks),
    taps: num(p?.n_taps),
    arrivalBuys: num(p?.n_arrival_buys),
    arrivalPurchases: num(p?.n_arrival_purchases),
    purchases: num(p?.n_purchases),
  };
}

/** Ce qui donne envie, endroit par endroit. */
export async function readSources(ask: Ask, s: Scope): Promise<SourceRow[]> {
  const rows = await ask(`select event, toString(properties.source) as source, uniq(person_id) as people
from events where event in ('lock_viewed', 'lock_tapped', 'paywall_viewed', 'checkout_started', 'purchase_completed') and ${where(s)}
group by event, source`);
  const out = new Map<string, SourceRow>();
  for (const r of rows) {
    const source = String(r.source ?? "");
    if (!source) continue;
    if (!out.has(source)) out.set(source, { source, locks: 0, taps: 0, offers: 0, buys: 0, purchases: 0 });
    const line = out.get(source)!;
    if (r.event === "lock_viewed") line.locks = num(r.people);
    if (r.event === "lock_tapped") line.taps = num(r.people);
    if (r.event === "paywall_viewed") line.offers = num(r.people);
    if (r.event === "checkout_started") line.buys = num(r.people);
    if (r.event === "purchase_completed") line.purchases = num(r.people);
  }
  return [...out.values()].sort((a, b) => b.purchases - a.purchases || b.buys - a.buys || b.offers - a.offers || b.locks - a.locks);
}

export type Limit = { seen: number; premium: number; monday: number; close: number };
/** Plus de réponse gratuite : ce qu'elle choisit devant son bilan. */
export async function readLimit(ask: Ask, s: Scope): Promise<Limit> {
  const [r] = await ask(`select uniqIf(person_id, event = 'credits_exhausted_viewed') as seen,
  uniqIf(person_id, properties.choice = 'premium') as premium,
  uniqIf(person_id, properties.choice = 'monday') as monday,
  uniqIf(person_id, properties.choice = 'close') as close
from events where event in ('credits_exhausted_viewed', 'credits_exhausted_choice') and ${where(s)}`);
  return { seen: num(r?.seen), premium: num(r?.premium), monday: num(r?.monday), close: num(r?.close) };
}

export type Later = { oldEnough: number; back: number; limited: number; limitedBack: number };
/**
 * Les retours, à durée de recul égale : la deuxième semaine après le compte
 * (`onboarding_completed` part à l'ouverture du compte), et les 14 jours qui
 * suivent la limite.
 */
export async function readLater(ask: Ask, s: Scope): Promise<Later> {
  const [[r], [l]] = await Promise.all([
    ask(`select countIf(t0 < now() - interval 14 day) as old_enough, countIf(t0 < now() - interval 14 day and back > 0) as n_back
from (
  select c.person_id as id, any(c.t0) as t0, countIf(o.t >= c.t0 + interval 7 day and o.t < c.t0 + interval 14 day) as back
  from (select person_id, min(timestamp) as t0 from events where event = 'onboarding_completed' and ${where(s)} group by person_id) as c
  left join (select person_id, timestamp as t from events where event = 'Application Opened' and ${where({ ...s, until: null }, { byOffer: false })}) as o
    on c.person_id = o.person_id
  group by c.person_id
)`),
    ask(`select countIf(t1 < now() - interval 14 day) as limited, countIf(t1 < now() - interval 14 day and back > 0) as n_back
from (
  select c.person_id as id, any(c.t1) as t1, countIf(toDate(o.t) > toDate(c.t1) and toDate(o.t) <= toDate(c.t1) + 14) as back
  from (select person_id, min(timestamp) as t1 from events where event = 'credits_exhausted_viewed' and ${where(s)} group by person_id) as c
  left join (select person_id, timestamp as t from events where event in ('scan_completed', 'routine_item_added') and ${where({ ...s, until: null }, { byOffer: false })}) as o
    on c.person_id = o.person_id
  group by c.person_id
)`),
  ]);
  return { oldEnough: num(r?.old_enough), back: num(r?.n_back), limited: num(l?.limited), limitedBack: num(l?.n_back) };
}

export type Installs = { since: number; weeks: { week: string; people: number }[] };
const WEEKS = 12;
const DAY = 86_400_000;
/** Installations : depuis le jour J, et semaine par semaine pour voir si du monde arrive. */
export async function readInstalls(ask: Ask, s: Scope, day0: string): Promise<Installs> {
  // Douze semaines pour le dessin, davantage si le jour J est plus ancien : le total depuis le jour J doit rester entier.
  const since = new Date(Math.min(Date.now() - WEEKS * 7 * DAY, Date.parse(day0))).toISOString();
  const rows = await ask(`select toString(toStartOfWeek(timestamp, 1)) as week, uniq(person_id) as people,
  uniqIf(person_id, timestamp >= toDateTime('${day(day0)}', 'UTC')) as since,
  toString(toStartOfWeek(now(), 1)) as this_week
from events where event = 'Application Installed' and ${where({ ...s, since, until: null }, { byOffer: false })} group by week order by week`);
  const people = new Map(rows.map((r) => [String(r.week).slice(0, 10), num(r.people)]));
  const current = rows.length > 0 ? Date.parse(String(rows[0].this_week).slice(0, 10)) : Number.NaN;
  return {
    since: rows.reduce((t, r) => t + num(r.since), 0),
    // Une semaine sans personne doit se voir : elle vaut zéro, elle ne disparaît pas.
    weeks: Number.isNaN(current)
      ? []
      : Array.from({ length: WEEKS }, (_, i) => {
          const week = new Date(current - (WEEKS - 1 - i) * 7 * DAY).toISOString().slice(0, 10);
          return { week, people: people.get(week) ?? 0 };
        }),
  };
}

export type Health = { last: string | null; refused: number };
/** La mesure marche-t-elle ? `refused` : valeurs arrivées sous la forme « ? », donc une faute dans le code de l'appli. */
export async function readHealth(ask: Ask, s: Scope): Promise<Health> {
  const props = [
    "source", "screen", "step", "level", "gem", "guess", "how", "choice", "where", "granted", "count", "free", "action", "kind", "plan", "trial",
    // Depuis la 1.0.12 : les remplaçants, les objectifs, les messages.
    "place", "case", "via", "last", "title", "from", "state", "block", "message", "position", "undone", "other", "first",
  ];
  const [r] = await ask(`select count() as n, toString(toTimeZone(max(timestamp), 'UTC')) as last,
  countIf(${props.map((p) => `toString(properties.${p}) = '?'`).join(" or ")}) as refused
from events where ${where(s)}`);
  if (!r || num(r.n) === 0) return { last: null, refused: 0 };
  return { last: new Date(`${String(r.last).slice(0, 19).replace(" ", "T")}Z`).toISOString(), refused: num(r.refused) };
}
