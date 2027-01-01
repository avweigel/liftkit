import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatDayLabel } from "@/lib/display/format-day";
import { isOptionalRow, parseSetCode } from "@/lib/set-code";
import { RunHeart } from "./run-heart";
import { RunSpeeds } from "./run-speeds";
import { formatRxReps, formatSetsReps, heavyShape } from "@/lib/display/reps";
import { cooldownItem, preferredCooldown } from "@/lib/program/cooldowns";
import { StartDayButton, StartOtherDayButton } from "./dashboard-start-button";
import { TonightCardio } from "./tonight-cardio";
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
  plannedMachine,
  pickForToday,
  SESSION_TITLES,
  type SessionId, blockEnding, plannedShortTitle, plannedTitle } from "@/lib/program/running";
import { loadLongMinutes, loadRunProfile, sessionOf, type CardioLog } from "@/lib/running-data";
import { EveningMobility, type MobilityStatus } from "./evening-mobility";
import { suggestedFlow } from "@/lib/program/mobility";
import { defaultWarmup } from "@/lib/program/warmups";
import { Horizon } from "@/components/horizon";
import { plannedCoreDay, resolveDay, type DayOverride } from "@/lib/program/effective";
import { WeekRail, type RailDay } from "./week-rail";
import { DayChange, DaySwaps, type SwapOptions } from "./day-swaps";
import { DayOrderControl } from "./day-order-control";
import { HeartRateCard } from "./heart-rate-card";
import { RowActions, type RowAction } from "./row-actions";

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

export type PlanDay = ActivePlan["plan_weeks"][number]["plan_days"][number];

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
  // the week's changes (a lift borrowed, a rest, another run) and the
  // core plan, so every date resolves to what it actually holds
  const sundayIso = addDays(mondayIso, 6);
  const [{ data: overrideRows }, corePlan, templates] = await Promise.all([
    supabase
      .from("day_overrides")
      .select("on_date, plan_day_id, rest, run, core_day_id, core_off")
      .eq("user_id", userId)
      .gte("on_date", mondayIso)
      .lte("on_date", addDays(sundayIso, 1))
      .returns<DayOverride[]>(),
    loadCorePlan(supabase, userId),
    loadTemplates(supabase, userId),
  ]);
  const overrides = new Map((overrideRows ?? []).map((o) => [o.on_date, o]));
  const coreDays = corePlan?.days ?? [];
  const resolve = (iso: string, weekday: number) => resolveDay(iso, weekday, planDays, coreDays, overrides.get(iso), templates);
  const tomorrowIso = addDays(local.iso, 1);
  const effToday = resolve(local.iso, local.weekday);
  const effTomorrow = resolve(tomorrowIso, nextWeekday(local.weekday));
  const todayDay = effToday.lift;
  const tomorrowDay = effTomorrow.lift;

  const profileOf = (d: PlanDay | null): DayProfile | null =>
    d
      ? classifyDay(
          d.name,
          d.plan_day_exercises.map((x) => x.exercise?.name ?? "").filter(Boolean),
        )
      : null;
  const todayProfile = profileOf(todayDay);
  const tomorrowProfile = profileOf(tomorrowDay);

  // today's lift, or a workout you built yourself today
  const todaySession =
    (todayDay ? sessions.find((s) => s.plan_day_id === todayDay.id && sessionDay(s) === local.iso) : null) ??
    sessions.find((s) => !s.plan_day_id && sessionDay(s) === local.iso) ??
    null;
  const ownWorkout = !!todaySession && !todaySession.plan_day_id;
  const openSession = sessions.find((s) => !s.finished_at) ?? null;

  // a week of cardio, plus the day before monday so tuesday can see it
  const { data: cardioRows } = await supabase
    .from("cardio_logs")
    .select("id, logged_on, kind, session, machine, minutes, km, avg_hr, speeds, hr_end, hr_1min, hr_2min")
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
  const runPlan = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, resolve(addDays(mondayIso, d - 1), d).run])) as Record<number, SessionId | null>;
  const running = pickForToday(cardioWeek.map(sessionOf), {
    today: todayProfile,
    tomorrow: tomorrowProfile,
    weekday: local.weekday,
    hardYesterday: hardOn(yesterday) || metconOn(yesterday),
    hardToday: hardOn(local.iso),
    plan: runPlan,
    chosen: !!overrides.get(local.iso)?.run && overrides.get(local.iso)?.run !== "none",
  });
  const [longMinutes, baseRunProfile] = await Promise.all([loadLongMinutes(userId), loadRunProfile(userId)]);
  const runProfile = { ...baseRunProfile, legsToday: !!todayProfile?.heavyLegs };

  const core = corePlan ? await loadCore(supabase, userId, local.iso, local.weekday, mondayIso, corePlan, effToday.core, overrides) : null;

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
  const runPlanned = !!effToday.run;
  // "no run today" was chosen by hand: nothing missed gets offered either
  const runOff = overrides.get(local.iso)?.run === "none";
  const runToday = runPlanned || cardioTonight.length > 0;
  // a walk after the lift still gets the lift day's longer stretch
  const ranOrWillRun = (runPlanned && effToday.run !== "walk") || cardioTonight.some((c) => c.session !== "walk");
  const gymDay = liftingDay || runPlanned;
  const dayKind = todayProfile?.kind ?? "other";
  // once it's done, the one you did, which isn't always the one suggested
  const stretchDone = routineRows?.find((r) => r.kind === "cooldown" && r.status === "done")?.details?.flow;
  const cooldownPick = gymDay ? ((stretchDone ? cooldownItem(stretchDone) : undefined) ?? preferredCooldown(dayKind, ranOrWillRun)) : null;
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
      // a rest isn't a step: the row with the swap covers it
      { key: "workout", show: !!todayDay || ownWorkout, done: !!todaySession?.finished_at },
    ],
    core: [{ key: "core", show: !!core, done: !!core?.doneToday }],
    // no run planned and nothing missed: the walk is there if you want it,
    // but it doesn't hold up the morning
    cardio: [{ key: "cardio", show: runToday || (running.pick !== "walk" && !runOff), done: cardioTonight.length > 0 || routine("cardio") === "skipped" }],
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
  const testFit = running.options.find((o) => o.id === "long")?.fit;
  if (testFit?.machine === "runwalk") testFit.machine = plannedMachine("long", runProfile.lastTest, local.iso);
  const strideFit = running.options.find((o) => o.id === "strides")?.fit;
  if (strideFit?.machine === "run") strideFit.machine = plannedMachine("strides", null, local.iso);
  const cardioFit = running.options.find((o) => o.id === running.pick)?.fit;
  const cardioSession = cardioFit
    ? buildSession(running.pick, cardioFit.machine, runProfile, { longMinutes, measurement: "metric" })
    : null;
  // the week's runs, one cell per day: what's planned, what got done,
  // and what slipped. minutes come from the session as it would be built
  // today, so the long run shows its current length
  const plannedMinutes = (id: SessionId, iso: string) =>
    buildSession(id, plannedMachine(id, runProfile.lastTest, iso), runProfile, { longMinutes, measurement: "metric" }).minutes;
  const doneIds = cardioWeek.map(sessionOf);
  const weekCardio: WeekCardioDay[] = [1, 2, 3, 4, 5, 6, 7].map((d) => {
    const iso = addDays(mondayIso, d - 1);
    const planned = resolve(iso, d).run;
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
      iso,
      weekday: d,
      planned,
      plannedMinutes: planned ? plannedMinutes(planned, iso) : null,
      logged,
      when,
      state,
      href: planned ? `/cardio?session=${planned}&machine=${plannedMachine(planned, runProfile.lastTest, iso)}` : null,
    };
  });
  // the latest easy or long run asks for its heart rate: today's always,
  // yesterday's until it has one. not the hard days: their average mixes
  // pushes with walks and says nothing, finishing the reps is the measure
  const isEasyRun = (c: CardioLog) => sessionOf(c) === "easy" || sessionOf(c) === "long";
  const hrLog = [...(cardioRows ?? [])].reverse().filter(isEasyRun).find((c) => c.logged_on === local.iso || (c.logged_on === yesterday && c.avg_hr == null)) ?? null;
  const recoveryLog = [...cardioWeek].reverse().find((c) => c.logged_on === local.iso && c.hr_1min != null) ?? null;
  const speedLog = [...cardioWeek].reverse().find((c) => c.logged_on === local.iso && c.speeds != null) ?? null;
  const tomorrowRun = weekCardio.find((w) => w.weekday === nextWeekday(local.weekday)) ?? null;

  // the rail: seven days, what each holds, what's done
  const liftDoneOn = (iso: string) => sessions.some((x) => x.finished_at && sessionDay(x) === iso && x.plan_day_id && planDays.some((d) => d.id === x.plan_day_id));
  const coreDoneOn = (iso: string) => sessions.some((x) => x.finished_at && sessionDay(x) === iso && x.plan_day_id && coreDays.some((d) => d.id === x.plan_day_id));
  const railDays: RailDay[] = [1, 2, 3, 4, 5, 6, 7].map((d) => {
    const iso = addDays(mondayIso, d - 1);
    const eff = resolve(iso, d);
    // a walk only ticks the run off when the walk was the plan
    const ran = cardioWeek.some((r) => r.logged_on === iso && (sessionOf(r) !== "walk" || eff.run === "walk"));
    return {
      iso,
      weekday: d,
      lift: eff.lift ? formatDayLabel(eff.lift.day_number, eff.lift.name).name : null,
      run: eff.run ? plannedShortTitle(eff.run, iso) : null,
      core: eff.core ? (eff.core.name ?? "Core").replace(/^core\s+/i, "").split(",")[0] : null,
      changed: eff.changed,
      liftDone: liftDoneOn(iso),
      runDone: ran,
      coreDone: coreDoneOn(iso),
      today: iso === local.iso,
      past: iso < local.iso,
    };
  });
  const swapOptions: SwapOptions = {
    date: local.iso,
    lifts: planDays.map((d) => ({ id: d.id, name: formatDayLabel(d.day_number, d.name).name, weekday: d.day_number })),
    templates: templates.map((t) => ({ id: t.id, name: t.name ?? "Template" })),
    cores: coreDays.map((d) => ({ id: d.id, name: d.name ?? `Day ${d.day_number}` })),
    current: { liftId: todayDay?.id ?? null, run: effToday.run, coreId: effToday.core?.id ?? null },
    liftStarted: !!todaySession,
  };

  const cardioLine =
    cardioTonight.length > 0
      ? `${SESSION_TITLES[cardioTonight[0].session]} logged${cardioTonight[0].km ? `, ${Number(cardioTonight[0].km).toFixed(1)} km` : ""}`
      : routine("cardio") === "skipped"
        ? "Not today"
        : cardioSession
          ? `${cardioFit?.machine === "hillsprint" ? cardioSession.title : SESSION_TITLES[running.pick]}, ${cardioSession.minutes} min`
          : "Rest";
  // the "if you have time" rows stay out of the estimate: the default
  // morning is the short one
  const workoutSets = todayDay ? todayDay.plan_day_exercises.filter((e) => !isOptionalRow(e.notes)).reduce((n, e) => n + e.prescribed_sets, 0) : 0;
  const extraSets = todayDay ? todayDay.plan_day_exercises.filter((e) => isOptionalRow(e.notes)).reduce((n, e) => n + e.prescribed_sets, 0) : 0;
  const workoutMinutes = todayDay ? Math.round(workoutSets * 1.6 + 5) : 0;
  const extraMinutes = Math.round(extraSets * 1.6);
  const mainCount = todayDay ? todayDay.plan_day_exercises.filter((e) => !isOptionalRow(e.notes)).length : 0;
  const cooldownMinutes = Number(cooldownPick?.dose?.match(/(\d+)/)?.[1] ?? 10);
  const warmupMinutes = Math.round((warmupPick.seconds ?? 480) / 60);
  const coreMinutes = /short|after the run/i.test(core?.suggested.name ?? "") ? 10 : 15;
  const sessionHref = todaySession ? `/log/${todaySession.id}` : null;
  type MorningStep = { key: string; title: string; line: string; state: StepState; href: string | null; minutes: number; optional?: boolean; action: RowAction };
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
            action: { primary: { label: "Start", href: "/warmup" }, done: { kind: "warmup" }, skip: { kind: "warmup" }, undo: { kind: "warmup" } },
          }
        : null;
    if (key === "workout")
      return !todayDay && !ownWorkout
        ? null
        : {
        key,
        title: todayDay || ownWorkout ? "Workout" : "Rest",
        line: ownWorkout ? "Your own workout" : todayDay ? `${formatDayLabel(todayDay.day_number, todayDay.name).name}, ${mainCount} exercises${extraMinutes > 0 && !todaySession?.finished_at ? `, +${extraMinutes} min if you have time` : ""}` : "Nothing planned",
        state: stateOf("workout"),
        href: sessionHref,
        minutes: workoutMinutes,
        action: {
          primary: todaySession ? { label: "Continue", href: `/log/${todaySession.id}` } : todayDay ? { label: "Start", startDayId: todayDay.id } : null,
          skip: todaySession ? undefined : { lift: true },
          swap: "workout",
        },
      };
    if (key === "cooldown")
      return gymDay && cooldownPick
        ? {
            key,
            title: "Stretch",
            line: cooldownPick.name,
            state: stateOf("cooldown"),
            href: "/cooldown",
            minutes: cooldownMinutes,
            action: { primary: { label: "Start", href: "/cooldown" }, done: { kind: "cooldown" }, skip: { kind: "cooldown" }, undo: { kind: "cooldown" } },
          }
        : null;
    if (key === "core")
      return core
        ? {
            key,
            title: "Core",
            line: core.doneToday ?? core.openToday?.name ?? core.suggested.name,
            state: stateOf("core"),
            href: core.openToday ? `/log/${core.openToday.id}` : null,
            minutes: coreMinutes,
            action: {
              primary: core.openToday ? { label: "Continue", href: `/log/${core.openToday.id}` } : { label: "Start", startDayId: core.suggested.id },
              skip: core.openToday ? undefined : { core: true },
              swap: "core",
            },
          }
        : null;
    if (key === "cardio")
      // no run today: the row keeps its place between the lift and core and
      // offers the walk. it's never the next step and adds no minutes
      return !runToday && (running.pick === "walk" || runOff)
        ? {
            key,
            title: "No run",
            line: `Optional hill walk, ${buildSession("walk", "walk", runProfile, { longMinutes, measurement: "metric" }).minutes} min`,
            state: "later",
            href: null,
            minutes: 0,
            optional: true,
            action: { primary: { label: "Walk", href: "/cardio?session=walk&machine=walk" }, swap: "cardio" },
          }
        : {
        key,
        title: cardioTonight.length > 0 ? (cardioTonight[0].session === "walk" ? "Walk" : "Run") : running.pick === "walk" ? "Walk" : "Run",
        line: cardioLine,
        state: stateOf("cardio"),
        href: cardioFit ? `/cardio?session=${running.pick}&machine=${cardioFit.machine}` : null,
        minutes: cardioTonight.length > 0 ? (cardioTonight[0].minutes ?? cardioSession?.minutes ?? 0) : (cardioSession?.minutes ?? 0),
        action: {
          primary: cardioFit ? { label: "Open", href: `/cardio?session=${running.pick}&machine=${cardioFit.machine}` } : null,
          skip: { kind: "cardio" },
          undo: cardioTonight.length > 0 ? undefined : { kind: "cardio" },
          swap: "cardio",
        },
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
    ? { label: morningSteps.every((st) => st.optional) ? "Nothing planned, enjoy it" : "Done for today", done: true }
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

  const endingBlock = blockEnding(local.iso);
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

      {activePlan && <WeekRail days={railDays} />}

      {activePlan && endingBlock != null && (
        <section className="card space-y-1 border-(--accent-line) p-5">
          <h2 className="display text-[22px]">Plan block {endingBlock + 1}</h2>
          <p className="text-[15px] text-(--muted)">
            Last week of block {endingBlock}. New lifts start Monday. Tell Claude what you liked, what bored you and what you want more of, and send Thursday&rsquo;s test.
          </p>
        </section>
      )}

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
          title={ownWorkout ? "Your own workout" : todayDay ? formatDayLabel(todayDay.day_number, todayDay.name).name : effToday.run ? `${plannedTitle(effToday.run, local.iso)} day` : "Rest day"}
          changed={effToday.changed}
          order={savedOrder}
          date={local.iso}
          swaps={swapOptions}
          tomorrow={[
            tomorrowDay ? formatDayLabel(tomorrowDay.day_number, tomorrowDay.name).name : null,
            tomorrowRun?.planned ? `${plannedTitle(tomorrowRun.planned, tomorrowIso)}${tomorrowRun.plannedMinutes ? ` ${tomorrowRun.plannedMinutes} min` : ""}` : null,
            effTomorrow.core ? (effTomorrow.core.name ?? "Core").split(",")[0] : null,
          ]
            .filter(Boolean)
            .join(", ") || "Rest day"}
          tomorrowHref={`/day/${tomorrowIso}`}
        />
      )}

      {hrLog && (
        <HeartRateCard
          key={hrLog.id}
          logId={hrLog.id}
          title={hrLog.logged_on === local.iso ? "How was the run?" : "How was yesterday's run?"}
          initial={hrLog.avg_hr ?? null}
        />
      )}

      {recoveryLog && <RunHeart log={recoveryLog} />}

      {speedLog && <RunSpeeds speeds={speedLog.speeds} walk={speedLog.session === "walk"} />}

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
          profile={runProfile}
          skipped={routine("cardio") === "skipped"}
        />
      )}

      {activePlan && (eveningNow() || todaySession?.finished_at) && (
        <TomorrowCard
          day={tomorrowDay}
          run={tomorrowRun}
          core={effTomorrow.core ? { name: effTomorrow.core.name ?? "Core" } : null}
          iso={tomorrowIso}
          weekday={nextWeekday(local.weekday)}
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
  title,
  tomorrow,
  tomorrowHref,
  swaps,
  changed = false,
  order,
  date,
}: {
  steps: Array<{ key: string; title: string; line: string; state: StepState; href: string | null; minutes: number; optional?: boolean; action?: RowAction }>;
  cta: { label: string; href?: string; startDayId?: string; done?: boolean };
  minutes: number;
  todayDay: PlanDay | null;
  todaySession: SessionRow | null;
  date: string;
  title: string;
  tomorrow: string;
  tomorrowHref?: string;
  swaps?: SwapOptions;
  changed?: boolean;
  order?: DayBlock[];
}) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  // a finished day says so up here, in words. nothing at the bottom looks
  // tappable once there is nothing left to do
  const left = cta.done ? cta.label : minutes === 0 ? "All done" : `About ${hours > 0 ? `${hours} h ` : ""}${mins > 0 || hours === 0 ? `${mins} min` : ""} left`;
  return (
    <section className="card overflow-hidden">
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="display text-[34px] leading-none">{title}</h2>
            <div className="label mt-1.5">
              {left}
              {changed ? ", changed from the plan" : ""}
            </div>
          </div>
          {swaps && <DayChange options={swaps} />}
        </div>

        <MorningRibbon steps={steps.filter((st) => !st.optional)} />

        <ul className="divide-y divide-(--border)">
          {steps.map((st) => {
            const inner = (
              <>
                <StepMark state={st.state} />
                <span className="min-w-0 flex-1">
                  <span className={`block text-[16px] font-semibold leading-tight ${st.state === "done" || st.optional ? "text-(--muted)" : ""}`}>{st.title}</span>
                  <span className="block truncate text-[14px] text-(--muted)">{st.line}</span>
                </span>
                {st.minutes > 0 && st.state !== "done" && (
                  <span className={`num shrink-0 text-[14px] ${st.state === "later" ? "text-(--faint)" : "text-(--muted)"}`}>{st.minutes} min</span>
                )}
              </>
            );
            const cls = `flex min-h-[56px] min-w-0 flex-1 items-center gap-3 py-2.5 ${st.state === "now" ? "text-(--foreground)" : ""}`;
            return (
              <li key={st.key} className="flex items-center gap-2">
                {st.href ? (
                  <Link href={st.href} className={cls}>
                    {inner}
                  </Link>
                ) : (
                  <div className={cls}>{inner}</div>
                )}
                {st.action && <RowActions action={st.action} state={st.state} date={date} swaps={swaps} />}
              </li>
            );
          })}
          {swaps && !steps.some((st) => st.key === "workout") && (
            <li className="flex items-center gap-1">
              <div className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-2">
                <StepMark state="later" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-semibold leading-tight text-(--muted)">No lift</span>
                  <span className="block text-[14px] text-(--muted)">Add one if the legs say so</span>
                </span>
              </div>
              <DaySwaps kind="workout" options={swaps} />
            </li>
          )}
          {swaps && !steps.some((st) => st.key === "core") && (
            <li className="flex items-center gap-1">
              <div className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 py-2">
                <StepMark state="later" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-semibold leading-tight text-(--muted)">No core</span>
                </span>
              </div>
              <DaySwaps kind="core" options={swaps} />
            </li>
          )}
          <li>
            <Link href={tomorrowHref ?? "/week"} className="flex min-h-[48px] items-center gap-3 py-2 text-(--muted)">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center text-(--faint)">
                <span className="h-1.5 w-1.5 rounded-full border border-current" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold">Tomorrow</span>
                <span className="block truncate text-[14px]">{tomorrow}</span>
              </span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-(--faint)" aria-hidden>
                <path d="M9 5l7 7-7 7" />
              </svg>
            </Link>
          </li>
        </ul>

        {!cta.done && order && steps.some((st) => st.key === "cardio") && steps.some((st) => st.key === "core") && (
          <div className="-mt-1 flex justify-end">
            <DayOrderControl order={order} />
          </div>
        )}

        {cta.done ? null : cta.href ? (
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

    </section>
  );
}

function TomorrowCard({
  day,
  run,
  core,
  iso,
  weekday,
}: {
  day: PlanDay | null;
  run: WeekCardioDay | null;
  core: { name: string } | null;
  iso: string;
  weekday: number;
}) {
  const label = day ? formatDayLabel(day.day_number, day.name) : null;
  const title = label ? label.name : run?.planned ? `${plannedTitle(run.planned, iso)} day` : "Rest day";
  const pieces: Array<{ name: string; line: string }> = [];
  if (day) pieces.push({ name: "Lift", line: `${label!.name}, ${previewItems(day).length} exercises` });
  if (run?.planned) pieces.push({ name: "Run", line: `${plannedTitle(run.planned, iso)}${run.plannedMinutes ? `, ${run.plannedMinutes} min` : ""}${day ? ", after the lift" : ""}` });
  if (core) pieces.push({ name: "Core", line: core.name });
  pieces.push({ name: "Evening", line: `${suggestedFlow(weekday).name}, optional` });
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="display text-[22px]">Tomorrow</h2>
        <Link href={`/day/${iso}`} className="text-[14px] font-semibold text-(--accent)">
          Open the day
        </Link>
      </div>
      <details className="card group overflow-hidden" open>
        <summary className="flex min-h-14 cursor-pointer list-none items-start gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <div className="display text-[26px]">{title}</div>
            <ul className="mt-2 space-y-1">
              {pieces.map((p) => (
                <li key={p.name} className="flex gap-2 text-[14px]">
                  <span className="w-14 shrink-0 text-(--muted)">{p.name}</span>
                  <span className="min-w-0 truncate">{p.line}</span>
                </li>
              ))}
            </ul>
          </div>
          {day && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mt-2 shrink-0 text-(--muted) transition-transform group-open:rotate-180" aria-hidden>
              <path d="M6 9l6 6 6-6" />
            </svg>
          )}
        </summary>
        {day && (
          <div className="border-t border-(--border) p-4">
            <DayExerciseList day={day} />
          </div>
        )}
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
  iso: string;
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
              ? plannedShortTitle(d.logged.session, d.iso)
              : d.planned
                ? plannedShortTitle(d.planned, d.iso)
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
export function DayExerciseList({ day }: { day: PlanDay }) {
  const all = previewItems(day);
  const main = all.filter((e) => !isOptionalRow(e.notes));
  const extra = all.filter((e) => isOptionalRow(e.notes));
  const extraMinutes = Math.round(extra.reduce((n, e) => n + e.prescribed_sets, 0) * 1.6);
  return (
    <div className="space-y-4">
      <ExerciseGroups items={main} />
      {extra.length > 0 && (
        <div className="space-y-2 border-t border-(--border) pt-3">
          <div className="flex items-baseline justify-between">
            <h4 className="display text-[17px]">If you have time</h4>
            <span className="num text-[14px] text-(--muted)">+{extraMinutes} min</span>
          </div>
          <ExerciseGroups items={extra} />
        </div>
      )}
    </div>
  );
}

function ExerciseGroups({ items: ordered }: { items: ReturnType<typeof previewItems> }) {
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
                      {e.prescribed_reps.includes(",") && !heavyShape(e.prescribed_reps)
                        ? formatRxReps(e.prescribed_reps)
                        : formatSetsReps(e.prescribed_sets, e.prescribed_reps)}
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

type CoreDay = CorePlan["plan_weeks"][number]["plan_days"][number];

async function loadCorePlan(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<{ plan: CorePlan; days: CoreDay[] } | null> {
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
  const days = plan.plan_weeks.flatMap((w) => w.plan_days).sort((a, b) => a.day_number - b.day_number);
  if (days.length === 0) return null;
  return { plan, days };
}

// your own saved workouts: the days of a plan called Templates
async function loadTemplates(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<PlanDay[]> {
  const { data } = await supabase
    .from("workout_plans")
    .select(
      `id,
       plan_weeks ( plan_days ( id, day_number, name,
         plan_day_exercises ( id, order_index, notes, prescribed_sets, prescribed_reps,
           exercise:exercises ( name ) ) ) )`,
    )
    .eq("owner_id", userId)
    .ilike("name", "templates")
    .limit(1)
    .returns<Array<{ id: string; plan_weeks: Array<{ plan_days: PlanDay[] }> }>>();
  const plan = data?.[0];
  if (!plan) return [];
  return plan.plan_weeks.flatMap((w) => w.plan_days).sort((a, b) => a.day_number - b.day_number);
}

async function loadCore(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  todayIso: string,
  weekday: number,
  mondayIso: string,
  corePlan: { plan: CorePlan; days: CoreDay[] },
  effective: CoreDay | null,
  overrides: Map<string, DayOverride>,
): Promise<CoreInfo | null> {
  const { plan, days } = corePlan;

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

  const nameOf = (d: CoreDay) => d.name ?? `Day ${d.day_number}`;
  const lastDay = last ? days.find((d) => d.id === last.plan_day_id) : null;
  const startedToday =
    !!last && !!lastDay && localToday(new Date(last.started_at)).iso === todayIso;
  const doneToday = startedToday && last?.finished_at ? nameOf(lastDay!) : null;
  const openToday =
    startedToday && !last?.finished_at ? { id: last!.id as string, name: nameOf(lastDay!) } : null;

  // no core today (sunday, or switched off) unless one is already going
  if (!effective && !startedToday) return null;

  // a core done earlier in the week isn't offered again while one that
  // was planned and skipped is still owed. a core you chose by hand for
  // today is taken as is.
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
  const chosenByHand = !!overrides.get(todayIso)?.core_day_id;
  const owed = [...Array.from({ length: 7 - weekday + 1 }, (_, i) => weekday + i), ...Array.from({ length: weekday - 1 }, (_, i) => i + 1)]
    .map((d) => plannedCoreDay(days, addDays(mondayIso, d - 1), d))
    .filter((d): d is CoreDay => !!d && !doneThisWeek.has(d.id));
  const shifted = effective && !chosenByHand && doneThisWeek.has(effective.id) ? owed.find((d) => d.id !== effective.id) : undefined;
  const pick = shifted ?? effective ?? lastDay ?? days[0];
  const dayName = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][weekday];
  const reason = shifted
    ? `${nameOf(effective!)} is ${dayName}'s core day, but you did it earlier this week. ${nameOf(shifted)} is still owed.`
    : chosenByHand
      ? "Your pick for today."
      : `${nameOf(pick)} is ${dayName}'s core day.`;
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
