import { evenPlanWeek, PLANNED_RUN, type SessionId } from "./running";

// a date can differ from the weekly plan: a lift borrowed from another
// day, a rest, another run, another core. the override row says what
// changed; everything it leaves null is "as the plan says".
export type DayOverride = {
  on_date: string;
  plan_day_id: string | null;
  rest: boolean;
  run: string | null;
  core_day_id: string | null;
  core_off: boolean;
};

export type PlanDayLite = { id: string; day_number: number; name: string | null };

// which core day belongs to which weekday (1 = Monday). monday holds the
// longest lift and the intervals, so it gets the short one (D). C, the
// longest, goes on thursday where there's no lift, and its dip bar work
// loads the wrist only once a week. B has the dragon flags, A is the
// leg-light one. sunday is the mobility session, no core.
const CORE_BY_WEEKDAY: Record<number, string | null> = { 1: "D", 2: "B", 3: "A", 4: "C", 5: "A", 6: "B", 7: null };

// every core day has a second version, because the same four went stale.
// A and B come twice a week, so the second time is the other version. C and
// D come once, so they take turns by the week. no core repeats in a week.
const CORE_PAIRS_FROM = "2027-01-02";
export function plannedCoreDay<T extends PlanDayLite>(days: T[], iso: string, weekday: number): T | null {
  const letter = CORE_BY_WEEKDAY[weekday];
  if (!letter) return null;
  const second = iso >= CORE_PAIRS_FROM && (letter === "A" || letter === "B" ? weekday >= 5 : evenPlanWeek(iso));
  return (second ? coreByLetter(days, `${letter}2`) : null) ?? coreByLetter(days, letter);
}

export const RUN_IDS: SessionId[] = ["intervals", "strides", "easy", "long", "walk"];

export type EffectiveDay = {
  iso: string;
  weekday: number;
  lift: PlanDayLite | null;
  run: SessionId | null;
  core: PlanDayLite | null;
  // true when any of the three differs from the plan
  changed: boolean;
};

function coreByLetter<T extends PlanDayLite>(days: T[], letter: string | null | undefined): T | null {
  if (!letter) return null;
  return days.find((d) => new RegExp(`^core\\s+${letter}\\b`, "i").test(d.name ?? "")) ?? null;
}

export function resolveDay<L extends PlanDayLite, C extends PlanDayLite>(
  iso: string,
  weekday: number,
  planDays: L[],
  coreDays: C[],
  override: DayOverride | null | undefined,
  // your templates: days that can be borrowed by id but have no weekday
  extraDays: L[] = [],
): EffectiveDay & { lift: L | null; core: C | null } {
  const plannedLift = planDays.find((d) => d.day_number === weekday) ?? null;
  const byId = (id: string) => planDays.find((d) => d.id === id) ?? extraDays.find((d) => d.id === id) ?? null;
  const lift = override?.rest ? null : override?.plan_day_id ? (byId(override.plan_day_id) ?? plannedLift) : plannedLift;

  const plannedRun = PLANNED_RUN[weekday] ?? null;
  const run: SessionId | null =
    override?.run == null ? plannedRun : override.run === "none" ? null : (RUN_IDS as string[]).includes(override.run) ? (override.run as SessionId) : plannedRun;

  const plannedCore = plannedCoreDay(coreDays, iso, weekday);
  const core = override?.core_off ? null : override?.core_day_id ? (coreDays.find((d) => d.id === override.core_day_id) ?? plannedCore) : plannedCore;

  const changed = lift?.id !== plannedLift?.id || run !== plannedRun || core?.id !== plannedCore?.id;
  return { iso, weekday, lift, run, core, changed };
}
