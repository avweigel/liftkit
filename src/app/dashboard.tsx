import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatDayLabel } from "@/lib/display/format-day";
import { parseSetCode } from "@/lib/set-code";
import { formatRxReps } from "@/lib/display/reps";
import { preferredCooldown } from "@/lib/program/cooldowns";
import { StartDayButton, StartOtherDayButton } from "./dashboard-start-button";
import { TonightCardio } from "./tonight-cardio";
import { DayOrderControl } from "./day-order-control";
import { normalizeOrder, type DayBlock } from "@/lib/program/day-order";
import {
  addDays,
  localToday,
  nextWeekday,
  weekStart,
} from "@/lib/local-date";
import { classifyDay, type DayProfile } from "@/lib/program/day-profile";
import {
  buildSession,
  DEFAULT_RUN_PROFILE,
  MACHINES_FOR,
  PLANNED_RUN,
  pickForToday,
  SESSION_TITLES,
  SHORT_TITLES,
  type SessionId,
} from "@/lib/program/running";
import { loadLongMinutes, sessionOf, type CardioLog } from "@/lib/running-data";
import { EveningMobility, type MobilityStatus } from "./evening-mobility";
import { suggestedFlow } from "@/lib/program/mobility";
import { defaultWarmup } from "@/lib/program/warmups";
import { Horizon } from "@/components/horizon";

type SessionRow = {
  id: string;
  started_at: string;
  finished_at: string | null;
  plan_day_id: string | null;
  plan_day: {
    day_number: number;
    name: string | null;
    plan_week: {
      plan: { id: string; name: string } | null;
    } | null;
  } | null;
};

type ActivePlan = {
  id: string;
  name: string;
  plan_weeks: Array<{
    plan_days: Array<{
      id: string;
      day_number: number;
      name: string | null;
      plan_day_exercises: Array<{
        id: string;
        order_index: number;
        notes: string | null;
        prescribed_sets: number;
        prescribed_reps: string;
        exercise: { name: string } | null;
      }>;
    }>;
  }>;
};

type PlanDay = ActivePlan["plan_weeks"][number]["plan_days"][number];

type CorePlan = {
  id: string;
  name: string;
  plan_weeks: Array<{
    plan_days: Array<{
      id: string;
      day_number: number;
      name: string | null;
      plan_day_exercises: Array<{ exercises: { name: string } | null }>;
    }>;
  }>;
};

type Props = { userId: string; email: string };

type StepState = "done" | "now" | "later";

export async function Dashboard({ userId }: Props) {
  const supabase = await createClient();
  const local = localToday();
  const mondayIso = weekStart(local);

  const [{ data: profile }, { count: planCount }, { data: recent }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("active_plan_id, day_order")
        .eq("id", userId)
        .maybeSingle(),
      supabase
        .from("workout_plans")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", userId),
      supabase
        .from("workout_sessions")
        .select(
          `id, started_at, finished_at, plan_day_id,
           plan_day:plan_days ( day_number, name,
             plan_week:plan_weeks ( plan:workout_plans ( id, name ) ) )`,
        )
        .eq("user_id", userId)
        .gte("started_at", `${addDays(mondayIso, -14)}T00:00:00Z`)
        .order("started_at", { ascending: false })
        .limit(40)
        .returns<SessionRow[]>(),
    ]);

  const activePlanId =
    (profile?.active_plan_id as string | null | undefined) ?? null;

  let activePlan: ActivePlan | null = null;
  if (activePlanId) {
    const { data } = await supabase
      .from("workout_plans")
      .select(
        `id, name,
         plan_weeks ( plan_days ( id, day_number, name,
           plan_day_exercises ( id, order_index, notes, prescribed_sets, prescribed_reps,
             exercise:exercises ( name ) ) ) )`,
      )
      .eq("id", activePlanId)
      .maybeSingle()
      .returns<ActivePlan>();
    activePlan = data;
  }

  const sessions = recent ?? [];
  const sessionDay = (s: SessionRow) =>
    localToday(new Date(s.started_at)).iso;

  const planDays = (activePlan?.plan_weeks ?? [])
    .flatMap((w) => w.plan_days)
    .sort((a, b) => a.day_number - b.day_number);
  const todayDay = planDays.find((d) => d.day_number === local.weekday) ?? null;
  const tomorrowDay =
    planDays.find((d) => d.day_number === nextWeekday(local.weekday)) ?? null;

  const profileOf = (d: PlanDay | null): DayProfile | null =>
    d
      ? classifyDay(
          d.name,
          d.plan_day_exercises.map((x) => x.exercise?.name ?? "").filter(Boolean),
        )
      : null;
  const todayProfile = profileOf(todayDay);
  const tomorrowProfile = profileOf(tomorrowDay);

  const todaySession = todayDay
    ? sessions.find(
        (s) => s.plan_day_id === todayDay.id && sessionDay(s) === local.iso,
      ) ?? null
    : null;
  const openSession = sessions.find((s) => !s.finished_at) ?? null;

  // a week of cardio, plus the day before monday so tuesday can see it
  const { data: cardioRows } = await supabase
    .from("cardio_logs")
    .select("id, logged_on, kind, session, machine, minutes, km")
    .eq("user_id", userId)
    .gte("logged_on", addDays(mondayIso, -1))
    .order("created_at", { ascending: true })
    .returns<CardioLog[]>();
  const cardioWeek = (cardioRows ?? []).filter((r) => r.logged_on >= mondayIso);
  const cardioTonight = cardioWeek
    .filter((r) => r.logged_on === local.iso)
    .map((r) => ({ id: r.id, session: sessionOf(r), minutes: r.minutes, machine: r.machine, km: r.km ?? null }));
  const yesterday = addDays(local.iso, -1);
  const metconOn = (day: string) =>
    sessions.some(
      (x) => x.finished_at && sessionDay(x) === day && /metcon|conditioning/i.test(x.plan_day?.name ?? ""),
    );
  const hardOn = (day: string) =>
    (cardioRows ?? []).some((r) => r.logged_on === day && sessionOf(r) === "intervals");
  const running = pickForToday(cardioWeek.map(sessionOf), {
    today: todayProfile,
    tomorrow: tomorrowProfile,
    weekday: local.weekday,
    hardYesterday: hardOn(yesterday) || metconOn(yesterday),
    hardToday: hardOn(local.iso),
  });
  const longMinutes = await loadLongMinutes(userId);

  const core = await loadCore(supabase, userId, local.iso, local.weekday, mondayIso);

  // which plan days have a session this week (mon to today)
  const doneThisWeek = new Set(
    sessions
      .filter((s) => s.plan_day_id && sessionDay(s) >= mondayIso)
      .map((s) => s.plan_day_id as string),
  );

  type RoutineKind = "warmup" | "cooldown" | "cardio" | "mobility";
  const { data: routineRows } = await supabase
    .from("routine_logs")
    .select("kind, status, details")
    .eq("user_id", userId)
    .eq("logged_on", local.iso)
    .returns<Array<{ kind: RoutineKind; status: "done" | "skipped"; details: { flow?: string | null } | null }>>();
  const routine = (k: RoutineKind) => routineRows?.find((r) => r.kind === k)?.status ?? null;
  const mobilityRow = routineRows?.find((r) => r.kind === "mobility");
  const mobilityStatus: MobilityStatus = mobilityRow ? { status: mobilityRow.status, flow: mobilityRow.details?.flow ?? null } : null;
  // a morning at the gym: a lift, a run, or both. the warm-up and the
  // stretch bracket it either way
  const liftingDay = !!todayDay && todayProfile?.kind !== "core";
  const runPlanned = !!PLANNED_RUN[local.weekday];
  const runToday = runPlanned || cardioTonight.length > 0;
  const gymDay = liftingDay || runPlanned;
  const dayKind = todayProfile?.kind ?? "other";
  const cooldownPick = gymDay ? preferredCooldown(dayKind, runToday) : null;
  const warmupPick = defaultWarmup(dayKind).open;

  // the day line: the first step not done after the last one you did is
  // "now". anything you passed without logging just sits there, quiet.
  // the stretch is always last: it's the piece that gives way when the
  // clock runs out.
  const savedOrder = normalizeOrder((profile as { day_order?: string[] | null } | null)?.day_order);
  const dayOrder: DayBlock[] = savedOrder;
  const blockSteps: Record<DayBlock, Array<{ key: string; show: boolean; done: boolean }>> = {
    strength: [
      { key: "warmup", show: gymDay, done: !!routine("warmup") },
      { key: "workout", show: !!todayDay || !runPlanned, done: !!todaySession?.finished_at },
    ],
    core: [{ key: "core", show: !!core, done: !!core?.doneToday }],
    // no run planned and nothing missed: the walk is there if you want it,
    // but it doesn't hold up the morning
    cardio: [{ key: "cardio", show: runToday || running.pick !== "walk", done: cardioTonight.length > 0 || routine("cardio") === "skipped" }],
  };
  const steps = [...dayOrder.flatMap((b) => blockSteps[b]), { key: "cooldown", show: gymDay, done: !!routine("cooldown") }].filter((st) => st.show);
  const lastDone = steps.reduce((acc, st, i) => (st.done ? i : acc), -1);
  const nowIdx = steps.findIndex((st, i) => !st.done && i > lastDone);
  const stateOf = (key: string): StepState => {
    const i = steps.findIndex((st) => st.key === key);
    if (i < 0) return "later";
    if (steps[i].done) return "done";
    return i === nowIdx ? "now" : "later";
  };
  // the morning as a list, in your order, with where each piece goes
  const cardioFit = running.options.find((o) => o.id === running.pick)?.fit;
  const cardioSession = cardioFit
    ? buildSession(running.pick, cardioFit.machine, DEFAULT_RUN_PROFILE, { longMinutes, measurement: "metric" })
    : null;
  // the week's runs, one cell per day: what's planned, what got done,
  // and what slipped. minutes come from the session as it would be built
  // today, so the long run shows its current length
  const plannedMinutes = (id: SessionId) =>
    buildSession(id, MACHINES_FOR[id][0], DEFAULT_RUN_PROFILE, { longMinutes, measurement: "metric" }).minutes;
  const doneIds = cardioWeek.map(sessionOf);
  const weekCardio: WeekCardioDay[] = [1, 2, 3, 4, 5, 6, 7].map((d) => {
    const iso = addDays(mondayIso, d - 1);
    const planned = PLANNED_RUN[d] ?? null;
    const logs = cardioWeek.filter((r) => r.logged_on === iso);
    const log = logs.find((r) => sessionOf(r) !== "walk") ?? logs[0] ?? null;
    const logged = log ? { session: sessionOf(log), minutes: log.minutes, km: log.km ?? null } : null;
    const when: WeekCardioDay["when"] = d < local.weekday ? "past" : d === local.weekday ? "today" : "ahead";
    const state: WeekCardioDay["state"] = logged
      ? "done"
      : !planned
        ? "none"
        : when === "ahead"
          ? "planned"
          : when === "today"
            ? routine("cardio") === "skipped"
              ? "skipped"
              : "planned"
            : doneIds.includes(planned)
              ? "moved"
              : "missed";
    return {
      weekday: d,
      planned,
      plannedMinutes: planned ? plannedMinutes(planned) : null,
      logged,
      when,
      state,
      href: planned ? `/cardio?session=${planned}&machine=${MACHINES_FOR[planned][0]}` : null,
    };
  });
  const tomorrowRun = weekCardio.find((w) => w.weekday === nextWeekday(local.weekday)) ?? null;

  const cardioLine =
    cardioTonight.length > 0
      ? `${SESSION_TITLES[cardioTonight[0].session]} logged${cardioTonight[0].km ? `, ${Number(cardioTonight[0].km).toFixed(1)} km` : ""}`
      : routine("cardio") === "skipped"
        ? "Not today"
        : cardioSession
          ? `${SESSION_TITLES[running.pick]}, ${cardioSession.minutes} min`
          : "Rest";
  const workoutSets = todayDay ? todayDay.plan_day_exercises.reduce((n, e) => n + e.prescribed_sets, 0) : 0;
  const workoutMinutes = todayDay ? Math.round(workoutSets * 1.6 + 5) : 0;
  const cooldownMinutes = Number(cooldownPick?.dose?.match(/(\d+)/)?.[1] ?? 10);
  const warmupMinutes = Math.round((warmupPick.seconds ?? 480) / 60);
  const coreMinutes = /after the run/i.test(core?.suggested.name ?? "") ? 10 : 15;
  const sessionHref = todaySession ? `/log/${todaySession.id}` : null;
  type MorningStep = { key: string; title: string; line: string; state: StepState; href: string | null; minutes: number };
  const stepFor = (key: string): MorningStep | null => {
    if (key === "warmup")
      return gymDay
        ? {
            key,
            title: "Warm-up",
            line: (warmupPick.seconds ?? 0) > 200 ? "Sun salutations, then your mobility" : "Sun salutations",
            state: stateOf("warmup"),
            href: "/warmup",
            minutes: warmupMinutes,
          }
        : null;
    if (key === "workout")
      return !todayDay && runPlanned
        ? null
        : {
        key,
        title: todayDay ? "Workout" : "Rest",
        line: todayDay ? `${formatDayLabel(todayDay.day_number, todayDay.name).name}, ${todayDay.plan_day_exercises.length} exercises` : "Nothing planned",
        state: stateOf("workout"),
        href: sessionHref,
        minutes: workoutMinutes,
      };
    if (key === "cooldown")
      return gymDay && cooldownPick ? { key, title: "Stretch", line: cooldownPick.name, state: stateOf("cooldown"), href: "/cooldown", minutes: cooldownMinutes } : null;
    if (key === "core")
      return core
        ? {
            key,
            title: "Core",
            line: core.doneToday ?? core.openToday?.name ?? core.suggested.name,
            state: stateOf("core"),
            href: core.openToday ? `/log/${core.openToday.id}` : null,
            minutes: coreMinutes,
          }
        : null;
    if (key === "cardio")
      return !runToday && running.pick === "walk"
        ? null
        : {
        key,
        title: cardioTonight.length > 0 ? (cardioTonight[0].session === "walk" ? "Walk" : "Run") : running.pick === "walk" ? "Walk" : "Run",
        line: cardioLine,
        state: stateOf("cardio"),
        href: cardioFit ? `/cardio?session=${running.pick}&machine=${cardioFit.machine}` : null,
        minutes: cardioTonight.length > 0 ? (cardioTonight[0].minutes ?? cardioSession?.minutes ?? 0) : (cardioSession?.minutes ?? 0),
      };
    return null;
  };
  const morningSteps: MorningStep[] = [...dayOrder.flatMap((b) => (b === "strength" ? ["warmup", "workout"] : b === "cardio" ? ["cardio"] : ["core"])), "cooldown"]
    .map(stepFor)
    .filter((x): x is MorningStep => !!x);
  const morningMinutes = morningSteps.filter((st) => st.state !== "done").reduce((n, st) => n + st.minutes, 0);
  const nowStep = morningSteps.find((st) => st.state === "now") ?? null;
  const nowKey = nowStep?.key ?? null;
  // the one button: whatever comes next
  const cta: { label: string; href?: string; startDayId?: string; done?: boolean } = !nowStep
    ? { label: "Done for today", done: true }
    : nowStep.key === "warmup" || nowStep.key === "workout"
      ? todaySession
        ? { label: "Continue the workout", href: `/log/${todaySession.id}` }
        : todayDay
          ? { label: "Start the morning", startDayId: todayDay.id }
          : { label: "Rest day", done: true }
      : nowStep.key === "cooldown"
        ? { label: "Start the cooldown", href: "/cooldown" }
        : nowStep.key === "core"
          ? core?.openToday
            ? { label: `Continue ${core.openToday.name}`, href: `/log/${core.openToday.id}` }
            : { label: `Start ${core?.suggested.name ?? "core"}`, startDayId: core?.suggested.id }
          : { label: running.pick === "walk" ? "Start the walk" : "Start the run", href: nowStep.href ?? "/cardio" };

  const dateLine = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Stockholm",
  }).format(new Date());

  return (
    <main className="mx-auto w-full max-w-lg flex-1 space-y-8 px-4 pt-4 pb-tabbar">
      <header className="space-y-1 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <div className="label">{dateLine}</div>
        <h1 className="display text-[38px]">{greeting()}</h1>
        {activePlan && (
          <Link
            href={`/plans/${activePlan.id}`}
            className="inline-flex text-[15px] text-(--muted) hover:text-(--foreground)"
          >
            {activePlan.name}
          </Link>
        )}
        <Horizon />
      </header>

      {openSession && openSession.id !== todaySession?.id && openSession.id !== core?.openToday?.id && (
        <Link
          href={`/log/${openSession.id}`}
          className="card flex items-center justify-between gap-3 border-(--accent-line) p-4"
        >
          <div className="min-w-0">
            <div className="label">Unfinished workout</div>
            <div className="truncate font-semibold">{sessionTitle(openSession)}</div>
          </div>
          <span className="btn btn-secondary btn-sm">Open</span>
        </Link>
      )}

      {!activePlan ? (
        <PickPlanCard hasAnyPlan={(planCount ?? 0) > 0} />
      ) : (
        <MorningCard
          steps={morningSteps}
          cta={cta}
          minutes={morningMinutes}
          todayDay={todayDay}
          todaySession={todaySession}
          savedOrder={savedOrder}
          title={todayDay ? formatDayLabel(todayDay.day_number, todayDay.name).name : runPlanned ? `${SESSION_TITLES[PLANNED_RUN[local.weekday]!]} day` : "Rest day"}
          tomorrow={tomorrowDay ? formatDayLabel(tomorrowDay.day_number, tomorrowDay.name).name : tomorrowRun?.planned ? SESSION_TITLES[tomorrowRun.planned] : "Rest day"}
        />
      )}

      {activePlan && <WeekCardio days={weekCardio} />}

      {activePlan && <EveningMobility suggested={suggestedFlow(local.weekday)} status={mobilityStatus} dateIso={local.iso} />}

      {/* the step you're on gets its own card when it has choices to make */}
      {activePlan && nowKey === "core" && core && <CoreCard core={core} />}
      {activePlan && nowKey === "cardio" && (
        <TonightCardio
          pick={running.pick}
          options={running.options}
          doneThisWeek={cardioWeek.map(sessionOf)}
          logged={cardioTonight}
          longMinutes={longMinutes}
          skipped={routine("cardio") === "skipped"}
        />
      )}

      {activePlan && (eveningNow() || todaySession?.finished_at) && (
        <TomorrowCard day={tomorrowDay} run={tomorrowRun} />
      )}

      {activePlan && planDays.length > 0 && (
        <WeekStrip
          days={planDays}
          todayNumber={local.weekday}
          done={doneThisWeek}
        />
      )}

      <RecentSessions sessions={sessions.filter((s) => s.finished_at).slice(0, 5)} />
    </main>
  );
}

function stockholmHour(): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hour12: false,
      timeZone: "Europe/Stockholm",
    }).format(new Date()),
  );
}

// from late afternoon on, the next thing you want to know is tomorrow
function eveningNow(): boolean {
  return stockholmHour() >= 17;
}

// the whole morning on one card: what's in it, in your order, with the
// pieces ticking off as they happen, and one button for whatever is next
export function MorningCard({
  steps,
  cta,
  minutes,
  todayDay,
  todaySession,
  savedOrder,
  title,
  tomorrow,
}: {
  steps: Array<{ key: string; title: string; line: string; state: StepState; href: string | null; minutes: number }>;
  cta: { label: string; href?: string; startDayId?: string; done?: boolean };
  minutes: number;
  todayDay: PlanDay | null;
  todaySession: SessionRow | null;
  savedOrder: DayBlock[];
  title: string;
  tomorrow: string;
}) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const left = minutes === 0 ? "All done" : `About ${hours > 0 ? `${hours} h ` : ""}${mins > 0 || hours === 0 ? `${mins} min` : ""} left`;
  return (
    <section className="card overflow-hidden">
      <div className="space-y-4 p-5">
        <div>
          <h2 className="display text-[32px] leading-none">{title}</h2>
          <div className="label mt-1.5">{left}</div>
        </div>

        <MorningRibbon steps={steps} />

        <ul className="divide-y divide-(--border)">
          {steps.map((st) => {
            const inner = (
              <>
                <StepMark state={st.state} />
                <span className="min-w-0 flex-1">
                  <span className={`block text-[16px] font-semibold leading-tight ${st.state === "done" ? "text-(--muted)" : ""}`}>{st.title}</span>
                  <span className="block truncate text-[14px] text-(--muted)">{st.line}</span>
                </span>
                {st.minutes > 0 && <span className={`num shrink-0 text-[15px] ${st.state === "later" ? "text-(--faint)" : "text-(--muted)"}`}>{st.minutes} min</span>}
              </>
            );
            const cls = `flex min-h-[52px] items-center gap-3 py-2 ${st.state === "now" ? "text-(--foreground)" : ""}`;
            return (
              <li key={st.key}>
                {st.href ? (
                  <Link href={st.href} className={cls}>
                    {inner}
                  </Link>
                ) : (
                  <div className={cls}>{inner}</div>
                )}
              </li>
            );
          })}
          <li className="flex min-h-[44px] items-center gap-3 py-2 text-(--faint)">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center">
              <span className="h-1.5 w-1.5 rounded-full border border-current" />
            </span>
            <span className="text-[14px]">Tomorrow, {tomorrow}</span>
          </li>
        </ul>

        {cta.done ? (
          <div className="btn btn-secondary btn-block pointer-events-none opacity-70">{cta.label}</div>
        ) : cta.href ? (
          <Link href={cta.href} className="btn btn-primary btn-block">
            {cta.label}
          </Link>
        ) : cta.startDayId ? (
          <StartDayButton dayId={cta.startDayId} label={cta.label} block />
        ) : null}
      </div>

      {todayDay && (
        <details className="group border-t border-(--border)">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-5 text-[14px] font-semibold text-(--accent) [&::-webkit-details-marker]:hidden">
            See the workout
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="transition-transform group-open:rotate-180" aria-hidden>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </summary>
          <div className="px-5 pb-4">
            <DayExerciseList day={todayDay} />
            {todaySession && (
              <Link href={`/log/${todaySession.id}`} className="btn btn-secondary btn-block mt-4">
                {todaySession.finished_at ? "View today's workout" : "Open the workout"}
              </Link>
            )}
          </div>
        </details>
      )}

      <details className="group border-t border-(--border)">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-5 text-[14px] font-semibold text-(--muted) [&::-webkit-details-marker]:hidden">
          Change today
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="transition-transform group-open:rotate-180" aria-hidden>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </summary>
        <div className="space-y-3 px-5 pb-4 text-[14px] text-(--muted)">
          <div className="flex items-center justify-between gap-3">
            <span>Order of the day</span>
            <DayOrderControl order={savedOrder} />
          </div>
          <p>Another day&rsquo;s workout is under Other days, below the week.</p>
        </div>
      </details>
    </section>
  );
}

function TomorrowCard({ day, run }: { day: PlanDay | null; run: WeekCardioDay | null }) {
  const evening = run?.planned ? (
    <p className="text-[14px] text-(--muted)">
      Run: <span className="text-(--foreground)">{SESSION_TITLES[run.planned]}</span>
      {run.plannedMinutes ? `, ${run.plannedMinutes} min` : ""}
      {day ? ", after the lift" : ""}
    </p>
  ) : (
    <p className="text-[14px] text-(--muted)">No run tomorrow.</p>
  );
  if (!day) {
    return (
      <section className="space-y-3">
        <h2 className="display text-[22px]">Tomorrow</h2>
        <div className="card space-y-1 p-5">
          <div className="display text-[20px]">{run?.planned ? `${SESSION_TITLES[run.planned]} day` : "Rest day"}</div>
          <p className="text-[14px] text-(--muted)">{run?.planned ? "No lifting. The run, then core, then a short stretch." : "Nothing planned."}</p>
          {run?.planned ? null : evening}
        </div>
      </section>
    );
  }
  const label = formatDayLabel(day.day_number, day.name);
  const count = previewItems(day).length;
  return (
    <section className="space-y-3">
      <h2 className="display text-[22px]">Tomorrow</h2>
      <div className="px-1">{evening}</div>
      <details className="card group overflow-hidden" open>
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <div className="label">{label.weekday}</div>
            <div className="display text-[24px]">{label.name}</div>
          </div>
          <span className="chip">
            <span className="num text-[13px]">{count}</span> exercises
          </span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-(--muted) transition-transform group-open:rotate-180" aria-hidden>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </summary>
        <div className="border-t border-(--border) p-4">
          <DayExerciseList day={day} />
        </div>
      </details>
    </section>
  );
}

// the morning as a strip of time: each piece as wide as the minutes it
// takes, filled in as it's done, and a small sun sitting over whatever
// is happening now. the one thing on the screen that says what kind of
// morning this is before you've read a word.
function MorningRibbon({ steps }: { steps: Array<{ key: string; state: StepState; minutes: number }> }) {
  const spans = steps.map((st) => Math.max(st.minutes, 4));
  const total = spans.reduce((n, m) => n + m, 0);
  if (total === 0) return null;
  const nowIdx = steps.findIndex((st) => st.state === "now");
  const before = spans.slice(0, nowIdx).reduce((n, m) => n + m, 0);
  const sunAt = nowIdx < 0 ? null : ((before + spans[nowIdx] / 2) / total) * 100;
  return (
    <div className="relative pt-5" aria-hidden>
      {sunAt != null && (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          className="absolute top-0 -translate-x-1/2 text-(--accent)"
          style={{ left: `${sunAt}%` }}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="12" cy="13" r="4" fill="currentColor" stroke="none" />
          <path d="M12 3.5v2.5M4.5 7.5l1.8 1.8M19.5 7.5l-1.8 1.8M3 13h2.5M18.5 13H21" />
        </svg>
      )}
      <div className="flex h-2.5 gap-[3px]">
        {steps.map((st, i) => (
          <div
            key={st.key}
            style={{ flexGrow: spans[i], flexBasis: 0 }}
            className={`rounded-full ${
              st.state === "done" ? "bg-(--accent)" : st.state === "now" ? "bg-(--accent-soft) ring-1 ring-inset ring-(--accent-line)" : "bg-(--surface-2)"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

function StepMark({ state }: { state: StepState }) {
  if (state === "done")
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-(--ok) text-(--surface)" aria-label="done">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
    );
  if (state === "now")
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center" aria-label="now">
        <span className="h-3 w-3 rounded-full bg-(--accent) ring-4 ring-(--accent-soft)" />
      </span>
    );
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center text-(--faint)" aria-hidden>
      <span className="h-1.5 w-1.5 rounded-full border border-current" />
    </span>
  );
}

type WeekCardioDay = {
  weekday: number;
  planned: SessionId | null;
  plannedMinutes: number | null;
  logged: { session: SessionId; minutes: number | null; km: number | null } | null;
  when: "past" | "today" | "ahead";
  state: "done" | "planned" | "skipped" | "moved" | "missed" | "none";
  href: string | null;
};

const WEEKDAY_SHORT = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// the week's running at a glance, so an evening can be planned before it
// arrives. a missed run stays visible until it's done on a free day.
function WeekCardio({ days }: { days: WeekCardioDay[] }) {
  const missed = days.filter((d) => d.state === "missed");
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="display text-[22px]">Cardio this week</h2>
        <span className="text-[13px] text-(--muted)">
          {days.filter((d) => d.state === "done").length} of {days.filter((d) => d.planned).length} runs
        </span>
      </div>
      <div className="card p-2">
        <ul className="grid grid-cols-7 gap-1">
          {days.map((d) => {
            const title = d.logged
              ? SHORT_TITLES[d.logged.session]
              : d.planned
                ? SHORT_TITLES[d.planned]
                : "";
            const detail = d.logged
              ? d.logged.km != null
                ? `${Number(d.logged.km).toFixed(1)} km`
                : d.logged.minutes
                  ? `${d.logged.minutes} min`
                  : ""
              : d.plannedMinutes
                ? `${d.plannedMinutes} min`
                : "";
            const tone =
              d.state === "done"
                ? "bg-(--ok-soft) text-(--ok)"
                : d.state === "missed"
                  ? "bg-(--surface-2) text-(--danger)"
                  : d.state === "skipped" || d.state === "moved"
                    ? "bg-(--surface-2) text-(--faint) line-through"
                    : d.state === "planned"
                      ? d.when === "today"
                        ? "bg-(--accent-soft) text-(--accent)"
                        : "bg-(--surface-2)"
                      : "text-(--faint)";
            const inner = (
              <>
                <span className={`label ${d.when === "today" ? "text-(--foreground)" : ""}`}>{WEEKDAY_SHORT[d.weekday]}</span>
                <span className="mt-1 block text-[12px] font-semibold leading-tight">{title || "\u00a0"}</span>
                <span className="num block text-[11px] leading-tight opacity-80">{detail || "\u00a0"}</span>
              </>
            );
            const cls = `flex min-h-16 flex-col items-center rounded-lg px-0.5 py-1.5 text-center ${tone}`;
            return (
              <li key={d.weekday}>
                {d.href && d.state !== "done" ? (
                  <Link href={d.href} className={cls}>
                    {inner}
                  </Link>
                ) : (
                  <div className={cls}>{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
        {missed.length > 0 && (
          <p className="px-1 pt-2 text-[13px] text-(--muted)">
            {missed.map((d) => `${SESSION_TITLES[d.planned!]} (${WEEKDAY_SHORT[d.weekday]})`).join(" and ")} not done yet. It will be offered on the next free evening.
          </p>
        )}
      </div>
    </section>
  );
}

function previewItems(day: PlanDay) {
  return day.plan_day_exercises
    .slice()
    .sort((a, b) => a.order_index - b.order_index)
    .filter((e) => !/^\s*(\[[A-Z]\d*\]\s*)?cooldown\b/i.test(e.notes ?? ""));
}

// the day's exercises grouped as they'll be done, with the plan's notes,
// so you can see what's coming without starting anything
function DayExerciseList({ day }: { day: PlanDay }) {
  const ordered = previewItems(day);
  // consecutive exercises with the same letter are one superset
  const groups: Array<{ letter: string | null; items: typeof ordered }> = [];
  for (const e of ordered) {
    const letter = parseSetCode(e.notes).code?.letter ?? null;
    const last = groups[groups.length - 1];
    if (last && letter && last.letter === letter) last.items.push(e);
    else groups.push({ letter, items: [e] });
  }
  return (
    <ol className="space-y-3">
      {groups.map((g, gi) => (
        <li key={gi} className="flex gap-3">
          <span className="num flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-(--accent-soft) text-[14px] text-(--accent)">
            {g.letter ?? gi + 1}
          </span>
          <ul className="min-w-0 flex-1 space-y-1.5">
            {g.items.map((e) => {
              const note = parseSetCode(e.notes).cleanNotes;
              return (
                <li key={e.id}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[15px] font-semibold">{e.exercise?.name ?? "Exercise"}</span>
                    <span className="num shrink-0 text-[14px] text-(--muted)">
                      {e.prescribed_reps.includes(",")
                        ? formatRxReps(e.prescribed_reps)
                        : `${e.prescribed_sets} × ${e.prescribed_reps}`}
                    </span>
                  </div>
                  {note && <p className="text-[13px] text-(--muted)">{note}</p>}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function greeting() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hour12: false,
      timeZone: "Europe/Stockholm",
    }).format(new Date()),
  );
  if (hour < 4) return "Late night";
  if (hour < 11) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function WeekStrip({
  days,
  todayNumber,
  done,
}: {
  days: PlanDay[];
  todayNumber: number;
  done: Set<string>;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="display text-[22px]">This week</h2>
      </div>
      <ul className="grid grid-cols-7 gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7].map((n) => {
          const d = days.find((x) => x.day_number === n);
          const label = formatDayLabel(n, d?.name);
          const isToday = n === todayNumber;
          const isDone = d ? done.has(d.id) : false;
          const past = n < todayNumber;
          return (
            <li key={n}>
              <div
                className={`flex h-[68px] flex-col items-center justify-center gap-1 rounded-xl text-center ${
                  isToday
                    ? "bg-(--accent-soft) ring-1 ring-(--accent-line)"
                    : "bg-(--surface)"
                }`}
              >
                <span className={`text-[12px] font-semibold ${isToday ? "text-(--accent)" : "text-(--muted)"}`}>
                  {label.weekdayShort.slice(0, 2)}
                </span>
                <span
                  aria-label={isDone ? "done" : d ? (past ? "not logged" : "planned") : "rest"}
                  className={`flex h-6 w-6 items-center justify-center rounded-full ${
                    isDone
                      ? "bg-(--ok) text-(--surface)"
                      : d
                        ? past
                          ? "border-2 border-(--border) opacity-50"
                          : "border-2 border-(--border)"
                        : ""
                  }`}
                >
                  {isDone ? (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  ) : !d ? (
                    <span className="h-1 w-1 rounded-full bg-(--faint)" />
                  ) : null}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <details className="card group overflow-hidden">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between px-4 font-semibold">
          Other days
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-(--muted) transition-transform group-open:rotate-180" aria-hidden>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </summary>
      <ul className="divide-y divide-(--border) border-t border-(--border)">
        {days
          .filter((d) => d.day_number !== todayNumber)
          .map((d) => {
            const label = formatDayLabel(d.day_number, d.name);
            return (
              <li key={d.id}>
                <details className="group/day">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
                    <div className="min-w-0 flex-1">
                      <span className="mr-2 text-[13px] font-semibold text-(--muted)">
                        {label.weekdayShort}
                      </span>
                      <span className="font-medium">{label.name}</span>
                    </div>
                    <span className="text-[13px] font-semibold text-(--muted) group-open/day:hidden">Preview</span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-(--muted) transition-transform group-open/day:rotate-180" aria-hidden>
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </summary>
                  <div className="space-y-3 px-4 pb-4">
                    <DayExerciseList day={d} />
                    <StartOtherDayButton dayId={d.id} label={`Start ${label.name}`} />
                  </div>
                </details>
              </li>
            );
          })}
      </ul>
      </details>
    </section>
  );
}

function RecentSessions({ sessions }: { sessions: SessionRow[] }) {
  if (sessions.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="display px-1 text-[22px]">Recent</h2>
      <ul className="card divide-y divide-(--border) overflow-hidden">
        {sessions.map((s) => (
          <li key={s.id}>
            <Link
              href={`/log/${s.id}`}
              className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:bg-(--surface-2)"
            >
              <div className="min-w-0">
                <div className="truncate font-medium">{sessionTitle(s)}</div>
                <div className="text-[13px] text-(--muted)">
                  {formatDate(s.started_at)}
                  {s.plan_day?.plan_week?.plan?.name
                    ? `, ${s.plan_day.plan_week.plan.name}`
                    : ""}
                </div>
              </div>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-(--faint)" aria-hidden>
                <path d="M9 5l7 7-7 7" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PickPlanCard({ hasAnyPlan }: { hasAnyPlan: boolean }) {
  return (
    <section className="card space-y-3 p-5">
      <h2 className="display text-[26px]">Pick a plan to follow</h2>
      <p className="text-[15px] text-(--muted)">
        {hasAnyPlan
          ? "Choose one of your plans and this screen will show each day's workout, your core routine and tonight's cardio."
          : "Import a plan from a Google Sheet to get started."}
      </p>
      <Link href={hasAnyPlan ? "/plans" : "/plans/new"} className="btn btn-primary btn-block">
        {hasAnyPlan ? "Choose a plan" : "Import a plan"}
      </Link>
    </section>
  );
}

function sessionTitle(s: SessionRow) {
  const day = s.plan_day;
  if (!day) return "Workout without a plan";
  return formatDayLabel(day.day_number, day.name).name;
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Europe/Stockholm",
  }).format(new Date(iso));
}

type CoreInfo = {
  planName: string;
  suggested: { id: string; name: string };
  others: Array<{ id: string; name: string }>;
  doneToday: string | null;
  openToday: { id: string; name: string } | null;
  reason: string;
};

// which core day belongs to which weekday (1 = Monday). C carries the
// hanging skill work on the pull day and friday, B the dragon flags, A
// is the leg-light one for the day after squats, D is the short floor
// set after the long run. sunday is the mobility session, no core.
const CORE_BY_WEEKDAY: Record<number, string | null> = { 1: "C", 2: "B", 3: "A", 4: "D", 5: "C", 6: "B", 7: null };

async function loadCore(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  todayIso: string,
  weekday: number,
  mondayIso: string,
): Promise<CoreInfo | null> {
  const { data: plans } = await supabase
    .from("workout_plans")
    .select("id, name, plan_weeks ( plan_days ( id, day_number, name, plan_day_exercises ( exercises ( name ) ) ) )")
    .eq("owner_id", userId)
    .ilike("name", "core%")
    .order("created_at", { ascending: false })
    .limit(1)
    .returns<CorePlan[]>();
  const plan = plans?.[0];
  if (!plan) return null;
  const days = plan.plan_weeks
    .flatMap((w) => w.plan_days)
    .sort((a, b) => a.day_number - b.day_number);
  if (days.length === 0) return null;

  const { data: last } = await supabase
    .from("workout_sessions")
    .select("id, plan_day_id, started_at, finished_at")
    .eq("user_id", userId)
    .in(
      "plan_day_id",
      days.map((d) => d.id),
    )
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nameOf = (d: (typeof days)[number]) => d.name ?? `Day ${d.day_number}`;
  const lastDay = last ? days.find((d) => d.id === last.plan_day_id) : null;
  const startedToday =
    !!last && !!lastDay && localToday(new Date(last.started_at)).iso === todayIso;
  const doneToday = startedToday && last?.finished_at ? nameOf(lastDay!) : null;
  const openToday =
    startedToday && !last?.finished_at ? { id: last!.id as string, name: nameOf(lastDay!) } : null;

  // each weekday has its core day. a swap earlier in the week shifts the
  // rest: a day already done this week isn't offered again while one
  // that was planned and skipped is still owed. fall back to rotating if
  // the plan's names don't carry letters.
  const letter = CORE_BY_WEEKDAY[weekday];
  if (!letter && !startedToday) return null;
  const byLetterOf = (l: string | null | undefined) =>
    l ? days.find((d) => new RegExp(`^core\\s+${l}\\b`, "i").test(d.name ?? "")) : undefined;
  const { data: weekRows } = await supabase
    .from("workout_sessions")
    .select("plan_day_id, started_at")
    .eq("user_id", userId)
    .in(
      "plan_day_id",
      days.map((d) => d.id),
    )
    .gte("started_at", `${mondayIso}T00:00:00`)
    .lt("started_at", `${todayIso}T00:00:00`);
  const doneThisWeek = new Set((weekRows ?? []).map((r) => r.plan_day_id as string));
  const planned = byLetterOf(letter);
  // the week's remaining letters from today on, then the ones already
  // passed: whichever hasn't been done yet comes first
  const owed = [...Array.from({ length: 7 - weekday + 1 }, (_, i) => weekday + i), ...Array.from({ length: weekday - 1 }, (_, i) => i + 1)]
    .map((d) => byLetterOf(CORE_BY_WEEKDAY[d]))
    .filter((d): d is NonNullable<typeof d> => !!d && !doneThisWeek.has(d.id));
  const shifted = planned && doneThisWeek.has(planned.id) ? owed.find((d) => d.id !== planned.id) : undefined;
  const byLetter = shifted ?? planned;
  const lastIdx = lastDay ? days.findIndex((d) => d.id === lastDay.id) : -1;
  const order = days.map((_, i) => days[(lastIdx + 1 + i) % days.length]);
  const pick = byLetter ?? order[0];
  const dayName = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][weekday];
  const reason = shifted
    ? `${nameOf(planned!)} is ${dayName}'s core day, but you did it earlier this week. ${nameOf(shifted)} is still owed.`
    : byLetter
      ? `${nameOf(byLetter)} is ${dayName}'s core day.`
      : lastDay
        ? `Next in the rotation after ${nameOf(lastDay)}.`
        : "Start the rotation with A.";
  const others = days.filter((d) => d.id !== pick.id).map((d) => ({ id: d.id, name: nameOf(d) }));

  return {
    planName: plan.name,
    suggested: { id: pick.id, name: nameOf(pick) },
    others,
    doneToday,
    openToday,
    reason,
  };
}

function CoreCard({ core }: { core: CoreInfo }) {
  if (core.openToday) {
    return (
      <section className="card flex items-center justify-between gap-3 p-4">
        <div>
          <div className="display text-[20px]">{core.openToday.name}</div>
          <div className="text-[13px] text-(--muted)">In progress</div>
        </div>
        <Link href={`/log/${core.openToday.id}`} className="btn btn-primary btn-sm">
          Continue
        </Link>
      </section>
    );
  }
  if (core.doneToday) {
    return (
      <section className="card flex items-center justify-between gap-3 p-4">
        <div>
          <div className="font-semibold">{core.doneToday}</div>
          <div className="text-[13px] text-(--muted)">Done for today</div>
        </div>
      </section>
    );
  }
  return (
    <section className="card space-y-3 p-4">
      <div>
        <div className="display text-[20px]">{core.suggested.name}</div>
        <p className="text-[14px] text-(--muted)">{core.reason}</p>
      </div>
      <div className="flex items-center gap-2">
        <StartDayButton
          dayId={core.suggested.id}
          label={`Start ${core.suggested.name}`}
          variant="secondary"
        />
        {core.others.length > 0 && <span className="label">or</span>}
        {core.others.map((o) => (
          <StartOtherDayButton key={o.id} dayId={o.id} label={o.name.replace(/^core\s+/i, "")} />
        ))}
      </div>
    </section>
  );
}
