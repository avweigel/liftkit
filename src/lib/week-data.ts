import type { createClient } from "@/lib/supabase/server";
import { addDays, localToday } from "@/lib/local-date";
import { formatDayLabel } from "@/lib/display/format-day";
import { resolveDay, type DayOverride } from "@/lib/program/effective";
import { plannedShortTitle } from "@/lib/program/running";
import { loadLongMinutes, sessionOf, type CardioLog } from "@/lib/running-data";
import type { PlanDay } from "@/app/dashboard";
import type { RailDay } from "@/app/week-rail";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type CoreDayLite = { id: string; day_number: number; name: string | null };

// one week of the active plan as it actually stands: the plan days, the
// core days, every change made to a date, and what got done. the day
// page and the week page both read from this.
export async function loadWeek(supabase: Supabase, userId: string, mondayIso: string, todayIso: string) {
  const { data: profile } = await supabase.from("profiles").select("active_plan_id").eq("id", userId).maybeSingle();
  const planId = (profile?.active_plan_id as string | null) ?? null;
  if (!planId) return null;

  const [{ data: plan }, { data: corePlans }, { data: overrideRows }, { data: sessions }, { data: cardio }, { data: templatesPlan }, longMinutes] = await Promise.all([
    supabase
      .from("workout_plans")
      .select(
        `id, name,
         plan_weeks ( plan_days ( id, day_number, name,
           plan_day_exercises ( id, order_index, notes, prescribed_sets, prescribed_reps,
             exercise:exercises ( name ) ) ) )`,
      )
      .eq("id", planId)
      .maybeSingle()
      .returns<{ id: string; name: string; plan_weeks: Array<{ plan_days: PlanDay[] }> }>(),
    supabase
      .from("workout_plans")
      .select("id, name, plan_weeks ( plan_days ( id, day_number, name ) )")
      .eq("owner_id", userId)
      .ilike("name", "core%")
      .order("created_at", { ascending: false })
      .limit(1)
      .returns<Array<{ id: string; plan_weeks: Array<{ plan_days: CoreDayLite[] }> }>>(),
    supabase
      .from("day_overrides")
      .select("on_date, plan_day_id, rest, run, core_day_id, core_off")
      .eq("user_id", userId)
      .gte("on_date", mondayIso)
      .lte("on_date", addDays(mondayIso, 6))
      .returns<DayOverride[]>(),
    supabase
      .from("workout_sessions")
      .select("id, plan_day_id, started_at, finished_at")
      .eq("user_id", userId)
      .gte("started_at", `${mondayIso}T00:00:00Z`)
      .lte("started_at", `${addDays(mondayIso, 7)}T00:00:00Z`),
    supabase
      .from("cardio_logs")
      .select("id, logged_on, kind, session, machine, minutes, km, speeds, avg_hr, hr_end, hr_1min, hr_2min")
      .eq("user_id", userId)
      .gte("logged_on", mondayIso)
      .lte("logged_on", addDays(mondayIso, 6))
      .returns<CardioLog[]>(),
    supabase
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
      .returns<Array<{ id: string; plan_weeks: Array<{ plan_days: PlanDay[] }> }>>(),
    loadLongMinutes(userId),
  ]);
  if (!plan) return null;

  const planDays = plan.plan_weeks.flatMap((w) => w.plan_days).sort((a, b) => a.day_number - b.day_number);
  const coreDays = (corePlans?.[0]?.plan_weeks ?? []).flatMap((w) => w.plan_days).sort((a, b) => a.day_number - b.day_number);
  const templates = (templatesPlan?.[0]?.plan_weeks ?? []).flatMap((w) => w.plan_days).sort((a, b) => a.day_number - b.day_number);
  const overrides = new Map((overrideRows ?? []).map((o) => [o.on_date, o]));
  const resolve = (iso: string, d: number) => resolveDay(iso, d, planDays, coreDays, overrides.get(iso), templates);
  const dayOf = (startedAt: string) => localToday(new Date(startedAt)).iso;
  const liftDoneOn = (iso: string) => (sessions ?? []).some((x) => x.finished_at && dayOf(x.started_at) === iso && planDays.some((d) => d.id === x.plan_day_id));
  const coreDoneOn = (iso: string) => (sessions ?? []).some((x) => x.finished_at && dayOf(x.started_at) === iso && coreDays.some((d) => d.id === x.plan_day_id));
  // a walk only counts as the day's run when the walk was the plan
  const runOn = (iso: string) => {
    const walkPlanned = resolve(iso, new Date(`${iso}T12:00:00Z`).getUTCDay() || 7).run === "walk";
    return (cardio ?? []).find((r) => r.logged_on === iso && (sessionOf(r) !== "walk" || walkPlanned)) ?? null;
  };

  const railDays: RailDay[] = [1, 2, 3, 4, 5, 6, 7].map((d) => {
    const iso = addDays(mondayIso, d - 1);
    const eff = resolve(iso, d);
    return {
      iso,
      weekday: d,
      lift: eff.lift ? formatDayLabel(eff.lift.day_number, eff.lift.name).name : null,
      run: eff.run ? plannedShortTitle(eff.run, iso) : null,
      core: eff.core ? (eff.core.name ?? "Core").replace(/^core\s+/i, "") : null,
      changed: eff.changed,
      liftDone: liftDoneOn(iso),
      runDone: !!runOn(iso),
      coreDone: coreDoneOn(iso),
      today: iso === todayIso,
      past: iso < todayIso,
    };
  });

  return { plan, planDays, coreDays, templates, overrides, resolve, liftDoneOn, coreDoneOn, runOn, railDays, longMinutes };
}
