import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleDashed, Eye, Hourglass, PlugZap, type LucideIcon } from "lucide-react";
import { PageHeader, SectionHeader } from "@/components/PageHeader";
import { InfoHint } from "@/components/InfoHint";
import { cn, formatRelative } from "@/lib/utils";
import {
  BEFORE,
  ENOUGH_ARRIVALS,
  ENOUGH_TO_NOTICE,
  SOURCE_LABEL,
  arrivalsSentence,
  buildPath,
  buildReadings,
  buildRows,
  formatPercent,
  fr,
  salesSentence,
  type Reading,
  type Row,
  type SourceRow,
  type State,
  type Step,
} from "@/lib/offer/report";
import type { OfferData } from "@/lib/queries/offer";

const STATE: Record<State, { icon: LucideIcon; pill: string }> = {
  good: { icon: CheckCircle2, pill: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  between: { icon: Eye, pill: "bg-amber-50 text-amber-800 ring-amber-200" },
  alert: { icon: AlertTriangle, pill: "bg-red-50 text-red-700 ring-red-200" },
  early: { icon: Hourglass, pill: "bg-slate-50 text-slate-600 ring-slate-200" },
};

function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" });
}

function Pill({ state, label }: { state: State; label: string }) {
  const { icon: Icon, pill } = STATE[state];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ring-1", pill)}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {label}
    </span>
  );
}

/** Pas de résultat à montrer : on dit pourquoi, et ce qu'il faut faire. */
function Notice({ status }: { status: Exclude<OfferData["status"], "live"> }) {
  const say = {
    waiting: {
      icon: Hourglass,
      title: "Pas encore sortie",
      text: "Personne n'a vu la nouvelle offre. Dès la première arrivée, cette page se remplit toute seule. En attendant, voici d'où l'on part.",
      tone: "bg-white",
    },
    off: {
      icon: PlugZap,
      title: "La lecture en direct n'est pas branchée",
      text: "Il manque trois réglages côté serveur : POSTHOG_HOST, POSTHOG_PROJECT_ID et POSTHOG_PERSONAL_API_KEY. En attendant, voici d'où l'on part.",
      tone: "bg-amber-50",
    },
    error: {
      icon: AlertTriangle,
      title: "PostHog n'a pas répondu",
      text: "Recharge la page dans une minute. Les chiffres d'avant restent affichés, ceux de maintenant reviendront.",
      tone: "bg-red-50",
    },
  }[status];
  const Icon = say.icon;
  return (
    <section className={cn("neo-card mb-8 flex items-start gap-4 p-6", say.tone)}>
      <Icon className="mt-0.5 h-6 w-6 shrink-0 text-foreground" aria-hidden />
      <div>
        <h2 className="text-[20px] font-bold tracking-tight">{say.title}</h2>
        <p className="mt-1 max-w-2xl text-[14px] text-muted-foreground">{fr(say.text)}</p>
      </div>
    </section>
  );
}

function Hero({ arrivals, purchases, byArrivals, day0, readings }: { arrivals: number; purchases: number; byArrivals: number; day0: string; readings: Reading[] }) {
  const others = purchases - byArrivals;
  const started = purchases === 0 ? "Aucun essai ni achat" : purchases === 1 ? "1 essai ou achat commencé" : `${purchases} essais ou achats commencés`;
  const next = readings.find((r) => r.next);
  const filled = Math.min(arrivals / ENOUGH_ARRIVALS, 1);
  return (
    <section className="neo-card mb-8 grid gap-8 p-6 lg:grid-cols-2">
      <div>
        <p className="text-[13px] text-muted-foreground">Depuis le {longDate(day0)}</p>
        <p className="mt-2 flex items-baseline gap-2">
          <span className="text-[52px] font-bold leading-none tracking-tight">{arrivals}</span>
          <span className="text-[15px] text-muted-foreground">arrivées sur les {ENOUGH_ARRIVALS} qu&apos;il faut pour juger les ventes</span>
        </p>
        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-violet-100" role="img" aria-label={`${arrivals} arrivées sur ${ENOUGH_ARRIVALS}`}>
          <div className="h-full rounded-full bg-violet-600" style={{ width: `${filled * 100}%` }} />
        </div>
        <p className="mt-5 text-[15px]">
          <b className="font-semibold">
            {started}
            {others > 0 && `, dont ${others} par ${others > 1 ? "d'anciens comptes" : "un ancien compte"}`}.
          </b>{" "}
          <span className="text-muted-foreground">{salesSentence(arrivals, byArrivals)}</span>
        </p>
        {purchases > 0 && (
          <Link href="/billing" className="mt-2 inline-block text-[13px] font-semibold text-violet-700 underline underline-offset-2">
            Voir combien paient vraiment
          </Link>
        )}
      </div>
      <div className="lg:border-l lg:pl-8">
        <h2 className="text-[16px] font-semibold tracking-tight">
          {next ? fr(`Prochain rendez-vous : ${next.date ? longDate(next.date) : `à ${ENOUGH_ARRIVALS} arrivées`}`) : "Tous les rendez-vous sont passés"}
        </h2>
        <ol className="mt-3 space-y-2.5">
          {readings.map((r) => {
            const Icon = r.done ? CheckCircle2 : r.next ? Eye : CircleDashed;
            return (
              <li key={r.label} className={cn("flex gap-2.5 text-[14px]", !r.done && !r.next && "text-muted-foreground")}>
                <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", r.done ? "text-emerald-600" : r.next ? "text-violet-600" : "text-slate-400")} aria-hidden />
                <span>
                  <b className="font-semibold">{r.label}</b>
                  {fr(` : ${r.says}`)}
                  {r.done && <span className="sr-only"> (passé)</span>}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function Count({ rows }: { rows: Row[] }) {
  const n = (s: State) => rows.filter((r) => r.state === s).length;
  const parts = [
    [n("alert"), "alerte", "alertes"],
    [n("between"), "à suivre", "à suivre"],
    [n("good"), "bon signe", "bons signes"],
    [n("early"), "trop tôt pour le dire", "trop tôt pour le dire"],
  ] as const;
  return <>{parts.filter(([k]) => k > 0).map(([k, one, many]) => `${k} ${k > 1 ? many : one}`).join(", ")}</>;
}

const COLUMNS = {
  live: "md:grid md:grid-cols-[minmax(0,1.7fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,1.2fr)] md:items-center md:gap-4",
  waiting: "md:grid md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-4",
};

function Measures({ rows, live }: { rows: Row[]; live: boolean }) {
  const columns = live ? COLUMNS.live : COLUMNS.waiting;
  const heads = live ? ["Ce qu'on regarde", "Avant", "Maintenant", "But", "Où on en est"] : ["Ce qu'on regarde", "Avant", "But"];
  return (
    <article className="neo-card mb-8 overflow-visible">
      <div className={cn("hidden border-b px-6 py-3 text-[12px] font-medium text-muted-foreground", columns)}>
        {heads.map((h) => (
          <span key={h}>{h}</span>
        ))}
      </div>
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.id} className={cn("px-6 py-4", columns)}>
            {/* Au téléphone, la bulle part du bord du titre : sinon elle sort de l'écran. */}
            <p className="relative text-[15px] font-medium leading-snug max-md:[&>span]:static">
              {r.label}
              <InfoHint text={r.help} />
            </p>
            <div className={cn("mt-2 grid gap-3 md:mt-0 md:contents", live ? "grid-cols-3" : "grid-cols-2")}>
              <Figure name="Avant" value={r.before} detail={r.beforeDetail} />
              {live && <Figure name="Maintenant" value={r.now} detail={r.nowDetail} strong />}
              <Figure name="But" value={r.goal} detail="" small />
            </div>
            {live && (
              <div className="mt-3 md:mt-0">
                <Pill state={r.state} label={r.stateLabel} />
                {r.state === "alert" && <p className="mt-1.5 text-[13px] leading-snug text-foreground">{r.action}</p>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </article>
  );
}

function Figure({ name, value, detail, strong, small }: { name: string; value: string; detail: string; strong?: boolean; small?: boolean }) {
  return (
    <p>
      <span className="block text-[12px] text-muted-foreground md:sr-only">{name}</span>
      <span className={cn("block tabular-nums", small ? "text-[13px] text-muted-foreground" : "text-[17px]", strong ? "font-bold" : !small && "text-muted-foreground")}>{value}</span>
      {detail && <span className="block text-[12px] text-muted-foreground">{detail}</span>}
    </p>
  );
}

/** Une barre par étape. Violet : maintenant. Trait gris : avant. Tant que rien n'est sorti, la barre grise est l'avant. */
function PathChart({ steps, live }: { steps: Step[]; live: boolean }) {
  const text = (v: number | null) => (v !== null ? formatPercent(v) : live ? "pas reçu" : "n'existait pas");
  return (
    <article className="neo-card mb-8 p-6">
      <div className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted-foreground">
        {live && (
          <span className="inline-flex items-center gap-2">
            <span className="h-3 w-5 rounded-r bg-violet-600" aria-hidden /> Maintenant
          </span>
        )}
        <span className="inline-flex items-center gap-2">
          {live ? <span className="h-4 w-[3px] bg-slate-500" aria-hidden /> : <span className="h-3 w-5 rounded-r bg-slate-400" aria-hidden />} Avant (17 au 31 décembre)
        </span>
      </div>
      <ul className="space-y-2.5">
        {steps.map((s) => {
          const main = live ? s.nowRate : s.beforeRate;
          return (
            <li
              key={s.id}
              tabIndex={0}
              className="group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-violet-300 sm:grid-cols-[220px_minmax(0,1fr)_150px]"
            >
              <span className="text-[14px]">{s.label}</span>
              <span className="relative order-last col-span-2 h-5 sm:order-none sm:col-span-1" aria-hidden>
                <span className="absolute inset-y-0 left-0 w-full border-l border-slate-300" />
                {main !== null && main > 0 && (
                  <span className={cn("absolute inset-y-0 left-0 rounded-r", live ? "bg-violet-600" : "bg-slate-400")} style={{ width: `${Math.min(main, 1) * 100}%` }} />
                )}
                {live && s.beforeRate !== null && (
                  <span className="absolute -inset-y-1 w-[3px] bg-slate-500 ring-1 ring-white" style={{ left: `calc(${Math.min(s.beforeRate, 1) * 100}% - 2px)` }} />
                )}
              </span>
              <span className="text-right text-[14px] tabular-nums sm:text-left">
                <b className="font-semibold">{text(main)}</b>
                {live && <span className="text-muted-foreground"> {s.beforeRate === null ? "nouveau" : `avant ${formatPercent(s.beforeRate)}`}</span>}
              </span>
              <span
                role="tooltip"
                className="pointer-events-none absolute left-0 top-full z-20 mt-1 hidden rounded-lg bg-[#111827] px-3 py-2 text-[12px] text-white shadow-lg group-hover:block group-focus-visible:block sm:left-[220px]"
              >
                {live && s.now !== null ? fr(`Maintenant : ${s.now} sur ${steps[0].now}. `) : ""}
                {fr(s.before === null ? "Avant : cet écran n'existait pas." : `Avant : ${s.before} sur ${steps[0].before}.`)}
              </span>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

const sourceName = (source: string) => fr(SOURCE_LABEL[source] ?? "Endroit inconnu");
const count = (n: number, base: number) => (base > 0 ? `${n} (${formatPercent(n / base)})` : String(n));

/** Un morceau fermé que presque personne ne touche ne donne envie de rien. */
function Unwanted({ row }: { row: SourceRow }) {
  if (row.locks < 50 || row.taps / row.locks >= 0.05) return null;
  return (
    <span className="mt-1 flex items-center gap-1.5 text-[13px] font-normal text-red-700">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {fr("Presque personne n'y touche : changer sa phrase, ou le retirer")}
    </span>
  );
}

function Sources({ rows }: { rows: SourceRow[] }) {
  if (rows.length === 0) {
    return <p className="neo-card mb-8 p-6 text-[14px] text-muted-foreground">Rien pour l&apos;instant. Chaque endroit d&apos;où l&apos;offre s&apos;ouvre aura sa ligne ici.</p>;
  }
  const cell = "px-3 py-3 text-right tabular-nums";
  return (
    <article className="neo-card mb-8">
      <ul className="divide-y md:hidden">
        {rows.map((r) => (
          <li key={r.source} className="px-6 py-4 text-[13px] text-muted-foreground">
            <p className="mb-1 text-[15px] font-medium leading-snug text-foreground">{sourceName(r.source)}</p>
            {r.locks > 0 && <p>{fr(`Morceau fermé : vu par ${r.locks}, touché par ${count(r.taps, r.locks)}`)}</p>}
            <p>{fr(`Offre : vue par ${r.offers}, « acheter » touché par ${count(r.buys, r.offers)}`)}</p>
            <p>
              {fr("Essai ou achat : ")}
              <b className="font-bold text-foreground">{r.purchases}</b>
            </p>
            <Unwanted row={r} />
          </li>
        ))}
      </ul>
      <table className="hidden w-full text-[14px] md:table">
        <thead className="text-[12px] text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="px-6 py-3 text-left font-medium">Ce qu&apos;elle voulait</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Ont vu le morceau fermé</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">L&apos;ont touché</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Ont vu l&apos;offre</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">{fr("Ont touché « acheter »")}</th>
            <th scope="col" className="px-6 py-3 text-right font-medium">Essai ou achat</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={r.source}>
              <th scope="row" className="px-6 py-3 text-left font-medium">
                {sourceName(r.source)}
                <Unwanted row={r} />
              </th>
              <td className={cell}>{r.locks || <span className="text-muted-foreground">Pas de morceau</span>}</td>
              <td className={cell}>{r.locks ? count(r.taps, r.locks) : ""}</td>
              <td className={cell}>{r.offers}</td>
              <td className={cell}>{count(r.buys, r.offers)}</td>
              <td className={cn(cell, "px-6 font-bold")}>{r.purchases}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

function LimitCard({ limit }: { limit: NonNullable<OfferData["limit"]> }) {
  const items = [
    { value: limit.seen, label: "ont vu leur bilan" },
    { value: limit.premium, label: "« Finir aujourd'hui »" },
    { value: limit.monday, label: "« Continuer lundi »" },
    { value: limit.close, label: "ont fermé" },
  ];
  return (
    <article className="neo-card mb-8 grid grid-cols-2 gap-6 p-6 sm:grid-cols-4">
      {items.map((i) => (
        <p key={i.label}>
          <span className="block text-[28px] font-bold leading-none tracking-tight">{i.value}</span>
          <span className="mt-1.5 block text-[13px] text-muted-foreground">{fr(i.label)}</span>
        </p>
      ))}
    </article>
  );
}

function Weeks({ weeks, day0 }: { weeks: OfferData["weeks"]; day0: string | null }) {
  const max = Math.max(...weeks.map((w) => w.people), 1);
  const best = weeks.findIndex((w) => w.people === max);
  // La semaine en cours n'est pas finie : elle ne se compare pas.
  const last = weeks.length - 2;
  const short = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return (
    <article className="neo-card mb-8 p-6">
      <div className="flex h-40 items-end gap-1.5 border-b border-slate-300 sm:gap-3">
        {weeks.map((w, i) => {
          const since = day0 !== null && Date.parse(w.week) + 7 * 86_400_000 > Date.parse(day0);
          const says = fr(`${short(w.week)} : ${w.people} ${w.people > 1 ? "installations" : "installation"}${i === weeks.length - 1 ? " (pas finie)" : ""}`);
          return (
            <div key={w.week} tabIndex={0} role="img" aria-label={`Semaine du ${says}`} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded outline-none focus-visible:ring-2 focus-visible:ring-violet-300">
              {(i === best || i === last) && <span className="mb-1 text-[13px] font-semibold tabular-nums">{w.people}</span>}
              <span
                className={cn("w-full max-w-6 rounded-t", since ? "bg-violet-600" : "bg-slate-400", i === weeks.length - 1 && "opacity-50")}
                style={{ height: `${(w.people / max) * 82}%` }}
              />
              <span
                role="tooltip"
                className={cn(
                  "pointer-events-none absolute bottom-full z-20 mb-1 hidden whitespace-nowrap rounded-lg bg-[#111827] px-3 py-2 text-[12px] text-white shadow-lg group-hover:block group-focus-visible:block",
                  // La bulle s'ouvre vers l'intérieur : elle ne sort jamais de l'écran.
                  i < 4 ? "left-0" : i >= weeks.length - 4 && "right-0",
                )}
              >
                {says}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1.5 sm:gap-3">
        {weeks.map((w, i) => (
          <span key={w.week} className={cn("flex min-w-0 flex-1 justify-center text-[11px] tabular-nums text-muted-foreground", i % 2 === 1 && "invisible sm:visible")}>
            <span className="whitespace-nowrap">{short(w.week)}</span>
          </span>
        ))}
      </div>
      <p className="mt-4 max-w-2xl text-[14px] text-muted-foreground">{arrivalsSentence(weeks)}</p>
    </article>
  );
}

const NOTES = [
  "Avant : 30 arrivées du 17 au 31 décembre 2026. Les quatre lignes sur les comptes et les retours : les comptes ouverts du 24 octobre au 12 décembre.",
  "D'où ça vient : le parcours, l'offre et l'achat de PostHog, les comptes de la base. Rien que des totaux : aucune réponse de santé, aucun produit, aucune personne.",
  "Les installations sont comptées au premier lancement. Les magasins en comptent un peu moins : 16 par semaine fin décembre, contre 20 ici.",
  "À lire à la main dans les magasins : la part des visiteurs de la fiche Google Play qui installent (16 % avant, but 33 %) et la note (3,89 avant).",
];

export function OfferView({ data, now = new Date() }: { data: OfferData; now?: Date }) {
  const live = data.status === "live" && data.after !== null && data.day0 !== null;
  const rows = buildRows(BEFORE, data.after);
  const steps = buildPath(BEFORE, data.after);
  // Une panne de la mesure se dit avant les chiffres : elle les fausse.
  const problems: string[] = [];
  if (live && data.silent.length > 0 && data.after!.arrivals >= ENOUGH_TO_NOTICE) {
    problems.push(`Jamais reçu : ${data.silent.join(", ")}. L'appli ne l'envoie sans doute pas : montre cette ligne à Claude.`);
  }
  if (live && data.health && data.health.refused > 0) {
    const n = data.health.refused;
    problems.push(`${n > 1 ? `${n} valeurs sont arrivées` : "1 valeur est arrivée"} sous la forme « ? ». C'est une faute dans le code de l'appli : montre cette ligne à Claude.`);
  }
  return (
    <>
      <PageHeader
        title="Nouvelle offre"
        subtitle={fr("Est-ce que ça marche ? Avant contre maintenant, sans l'équipe ni les robots.")}
      />

      {live ? (
        <Hero
          arrivals={data.after!.arrivals}
          purchases={data.after!.purchases}
          byArrivals={data.after!.arrivalPurchases}
          day0={data.day0!}
          readings={buildReadings(data.day0, data.after!.arrivals, now)}
        />
      ) : (
        <Notice status={data.status === "live" ? "waiting" : data.status} />
      )}

      {problems.map((text) => (
        <p key={text} className="mb-8 flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-[14px] text-red-800 ring-1 ring-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {fr(text)}
        </p>
      ))}

      <SectionHeader
        title="En un coup d'œil"
        subtitle={live ? undefined : "Les chiffres d'avant, et le but de chacun."}
        actions={live ? <span className="text-[13px] text-muted-foreground"><Count rows={rows} /></span> : undefined}
      />
      <Measures rows={rows} live={live} />

      <SectionHeader title="Le chemin" subtitle="Sur 100 arrivées, combien vont jusque-là." />
      <PathChart steps={steps} live={live} />

      {live && (
        <>
          <SectionHeader
            title="Ce qui donne envie"
            subtitle="Ce qu'elle voulait faire quand l'offre s'est ouverte, en nombre de personnes. En haut, ce qui fait payer."
          />
          <Sources rows={data.sources} />
        </>
      )}

      {live && data.limit && data.limit.seen > 0 && (
        <>
          <SectionHeader title="Quand il ne reste plus de réponse gratuite" />
          <LimitCard limit={data.limit} />
        </>
      )}

      {data.weeks.length > 2 && (
        <>
          <SectionHeader title="Installations par semaine" />
          <Weeks weeks={data.weeks} day0={data.day0} />
        </>
      )}

      <ul className="max-w-3xl space-y-1.5 text-[13px] leading-relaxed text-muted-foreground">
        {live && data.health?.last && <li>Dernier évènement reçu {formatRelative(data.health.last)}.</li>}
        {NOTES.map((n) => (
          <li key={n}>{fr(n)}</li>
        ))}
      </ul>
    </>
  );
}
