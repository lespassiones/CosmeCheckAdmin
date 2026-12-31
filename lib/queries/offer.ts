/**
 * Page « Nouvelle offre » : rassemble PostHog (parcours, offre, achat) et la base
 * (comptes, premières actions), en totaux seulement.
 *
 * PostHog demande trois réglages côté serveur : POSTHOG_HOST, POSTHOG_PROJECT_ID
 * et POSTHOG_PERSONAL_API_KEY (lecture seule). Sans eux, la page montre le point
 * de départ et dit ce qui manque : jamais des zéros qui passeraient pour un
 * résultat.
 */
import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import { isAdminEmail } from "@/lib/authGuard";
import { readDay0, readHealth, readInstalls, readLater, readLimit, readPath, readSources, type Ask, type Health, type Limit, type Scope } from "@/lib/offer/posthog";
import type { Snapshot, SourceRow } from "@/lib/offer/report";

const OFFER = 2;
/** Aucune personne n'a pu voir la nouvelle offre avant ce jour. */
const EARLIEST = "2026-12-31T00:00:00Z";
const DAY = 86_400_000;

export type OfferData = {
  /** `off` : réglages absents. `error` : PostHog n'a pas répondu. `waiting` : branché, mais pas encore sortie. */
  status: "off" | "error" | "waiting" | "live";
  readAt: string;
  day0: string | null;
  after: Snapshot | null;
  sources: SourceRow[];
  limit: Limit | null;
  weeks: { week: string; people: number }[];
  health: Health | null;
  /** Ce que l'appli n'a jamais envoyé. À ne pas confondre avec un zéro. */
  silent: string[];
};

function posthog(): Ask | null {
  const host = (process.env.POSTHOG_HOST ?? "").replace(/\/$/, "");
  const project = process.env.POSTHOG_PROJECT_ID;
  const key = process.env.POSTHOG_PERSONAL_API_KEY;
  if (!host || !project || !key) return null;
  return async (query) => {
    const res = await fetch(`${host}/api/projects/${encodeURIComponent(project)}/query/`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: { kind: "HogQLQuery", query } }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    // Le détail de l'erreur cite la requête, pas la clé.
    if (!res.ok) throw new Error(`PostHog ${res.status} : ${(await res.text()).slice(0, 300)}`);
    const body = (await res.json()) as { columns?: string[]; results?: unknown[][] };
    const columns = body.columns ?? [];
    return (body.results ?? []).map((line) => Object.fromEntries(columns.map((c, i) => [c, line[i]])));
  };
}

/** Même règle que la page Croissance, plus les adresses de l'équipe. */
const TEAM = [/@cosme-check\.com$/, /@cosmecheck/, /\.(test|local|dev)$/, /^debug_test/, /testcivique/, /@example\./, /@email\.com$/, /biendou/, /@pixia-one\.com$/];

/** Identifiants des comptes d'équipe et de test. Les adresses restent ici : seuls les identifiants sortent. */
async function teamIds(): Promise<Set<string>> {
  const auth = supabaseAdmin().auth.admin;
  const ids = new Set<string>();
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await auth.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Comptes d'équipe illisibles : ${error.message}`);
    for (const u of data.users) {
      const email = (u.email ?? "").toLowerCase();
      if (isAdminEmail(email) || TEAM.some((re) => re.test(email))) ids.add(u.id);
    }
    if (data.users.length < 1000) break;
  }
  return ids;
}

type Line = { user_id: string; at: string };
const ACTIONS = [
  { table: "analyses", at: "created_at" },
  { table: "scan_events", at: "created_at" },
  { table: "advisor_messages", at: "created_at" },
  { table: "coherence_analyses", at: "created_at" },
  { table: "routine_items", at: "added_at" },
] as const;

/** Toutes les lignes, mille par mille : la base n'en rend jamais plus d'un coup, et n'avertit pas. */
async function readAll<T>(what: string, page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(`${what} : lecture impossible, ${error.message}`);
    const lines = (data ?? []) as T[];
    out.push(...lines);
    if (lines.length < 1000) return out;
  }
}

/** Comptes ouverts depuis le jour J, et combien ont fait quelque chose dans leurs 7 premiers jours. */
async function readAccounts(day0: string, team: Set<string>): Promise<{ total: number; oldEnough: number; acted: number }> {
  const db = supabaseAdmin().schema("cosme_check");
  const profiles = await readAll<{ id: string; created_at: string }>("Comptes", (from, to) =>
    db.from("user_profiles").select("id, created_at").gte("created_at", day0).order("created_at").order("id").range(from, to),
  );
  const real = profiles.filter((p) => !team.has(p.id));
  const old = new Map(real.filter((p) => Date.now() - Date.parse(p.created_at) >= 7 * DAY).map((p) => [p.id, Date.parse(p.created_at)]));
  const acted = new Set<string>();
  const ids = [...old.keys()];
  for (let i = 0; i < ids.length; i += 60) {
    const group = ids.slice(i, i + 60);
    const until = new Date(Math.max(...group.map((id) => old.get(id)!)) + 7 * DAY).toISOString();
    const lists = await Promise.all(
      ACTIONS.map(({ table, at }) =>
        readAll<Line>(table, (from, to) => {
          const q = db.from(table).select(`user_id, at:${at}`).in("user_id", group).lt(at, until);
          return (table === "advisor_messages" ? q.eq("role", "user") : q).order(at).order("user_id").range(from, to);
        }),
      ),
    );
    for (const l of lists.flat()) {
      const start = old.get(l.user_id);
      if (start !== undefined && Date.parse(l.at) < start + 7 * DAY) acted.add(l.user_id);
    }
  }
  return { total: real.length, oldEnough: old.size, acted: acted.size };
}

/** `period` ne sert qu'à rejouer l'avant (`offer: null`), pour vérifier la page sur de vraies données. */
export async function fetchOffer(period: Pick<Scope, "offer" | "since"> = { offer: OFFER, since: EARLIEST }): Promise<OfferData> {
  const empty: OfferData = { status: "off", readAt: new Date().toISOString(), day0: null, after: null, sources: [], limit: null, weeks: [], health: null, silent: [] };
  const ask = posthog();
  if (!ask) return empty;
  try {
    const team = await teamIds();
    const scope: Scope = { ...period, until: null, team: [...team] };
    const day0 = await readDay0(ask, scope);
    if (!day0) return { ...empty, status: "waiting", weeks: (await readInstalls(ask, scope, empty.readAt)).weeks };
    const [path, sources, limit, later, installs, health, accounts] = await Promise.all([
      readPath(ask, scope),
      readSources(ask, scope),
      readLimit(ask, scope),
      readLater(ask, scope),
      readInstalls(ask, scope, day0),
      readHealth(ask, scope),
      readAccounts(day0, team),
    ]);
    const after: Snapshot = {
      arrivals: path.arrivals,
      scan: path.steps.scan ?? 0,
      verdict: path.steps.verdict ?? 0,
      agreed: path.answered > 0 ? path.agreed : null,
      compat: path.steps.compat ?? 0,
      alternative: path.steps.alternative ?? null,
      paywall: path.steps.paywall ?? 0,
      arrivalBuys: path.arrivalBuys,
      arrivalPurchases: path.arrivalPurchases,
      verdictSeconds: path.verdictSeconds,
      timed: path.timed,
      consent: { n: path.agreed, of: path.answered > 0 ? (path.steps.consent ?? 0) : 0 },
      buyTap: { n: path.buys, of: path.offers },
      sheetClosed: { n: path.closed, of: path.buys },
      lockTap: { n: path.taps, of: path.locks },
      accounts: { n: accounts.total, of: installs.since },
      actedInWeek: { n: accounts.acted, of: accounts.oldEnough },
      reopened: { n: later.back, of: later.oldEnough },
      afterLimit: { n: later.limitedBack, of: later.limited },
      purchases: path.purchases,
    };
    const silent = [
      path.answered === 0 && "la réponse à l'accord santé",
      after.alternative === null && "le remplaçant du parcours",
      path.locks === 0 && "les morceaux fermés",
    ].filter((x): x is string => x !== false);
    return { status: "live", readAt: empty.readAt, day0, after, sources, limit, weeks: installs.weeks, health, silent };
  } catch (e) {
    // Jamais silencieux, jamais des zéros : la page dit que la lecture a échoué.
    console.error("[offre] lecture impossible :", e instanceof Error ? e.message : e);
    return { ...empty, status: "error" };
  }
}
