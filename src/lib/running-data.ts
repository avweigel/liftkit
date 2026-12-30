import { createClient } from "@/lib/supabase/server";
import { DEFAULT_RUN_PROFILE, isLightWeek, ladderLevel, longMinutesAt, sinceLastGap, type DayContext, type RunProfile, type SessionId } from "@/lib/program/running";
import { classifyDay, type DayProfile } from "@/lib/program/day-profile";
import { addDays, localToday, nextWeekday, weekStart } from "@/lib/local-date";

export type CardioLog = {
  id: string;
  logged_on: string;
  kind: string;
  session: SessionId | null;
  machine: string | null;
  minutes: number | null;
  km?: number | null;
  avg_hr?: number | null;
  // when the run stopped, then one and two minutes later
  hr_end?: number | null;
  hr_1min?: number | null;
  hr_2min?: number | null;
  speeds?: unknown;
};

// logs from before the running plan only have a kind
// how far heart rate falls in the first minute after stopping. a bigger
// drop is a fitter heart, but only next to runs that ended about as high
export function recoveryOf(log: Pick<CardioLog, "hr_end" | "hr_1min">): number | null {
  return log.hr_end != null && log.hr_1min != null ? log.hr_end - log.hr_1min : null;
}

export function sessionOf(log: Pick<CardioLog, "kind" | "session">): SessionId {
  if (log.session) return log.session;
  if (log.kind === "intervals") return "intervals";
  if (log.kind === "tempo" || log.kind === "long") return "long";
  if (log.kind === "walk") return "walk";
  return "easy";
}

// written on a log when the session was finished as set. each one is a
// step up that session's ladder
export const EARNED = "earned";

// the ladders start here. older runs were built differently
const LADDER_START = "2026-12-22";
const LADDER_MACHINE: Record<SessionId, string> = { intervals: "run", strides: "run", easy: "runwalk", long: "runwalk", walk: "walk" };

export async function loadRunProfile(userId: string): Promise<RunProfile> {
  const supabase = await createClient();
  const [{ data }, { data: logs }, longLevel, { data: test }] = await Promise.all([
    supabase
      .from("profiles")
      .select("max_hr, easy_pace_s, push_kmh")
      .eq("id", userId)
      .maybeSingle<{ max_hr: number | null; easy_pace_s: number | null; push_kmh: number | string | null }>(),
    supabase
      .from("cardio_logs")
      .select("session, machine, notes, logged_on")
      .eq("user_id", userId)
      .gte("logged_on", LADDER_START)
      .order("logged_on", { ascending: true })
      .order("created_at", { ascending: true })
      .returns<Array<{ session: SessionId | null; machine: string | null; notes: string | null; logged_on: string }>>(),
    loadLongLevel(userId),
    supabase
      .from("cardio_logs")
      .select("logged_on")
      .eq("user_id", userId)
      .eq("machine", "test")
      .order("logged_on", { ascending: false })
      .limit(1)
      .maybeSingle<{ logged_on: string }>(),
  ]);
  // only the standard version of each run is on its ladder: a bike day or a
  // pyramid is neither a step up nor a miss
  const earned = (id: SessionId, machine = LADDER_MACHINE[id]) =>
    ladderLevel((logs ?? []).filter((l) => l.session === id && l.machine === machine).map((l) => ({ ...l, earned: l.notes === EARNED })));
  return {
    maxHr: data?.max_hr ?? DEFAULT_RUN_PROFILE.maxHr,
    easyPaceS: data?.easy_pace_s ?? DEFAULT_RUN_PROFILE.easyPaceS,
    intervalLevel: earned("intervals"),
    walkLevel: earned("walk"),
    strideLevel: earned("strides"),
    hillLevel: earned("strides", "hillsprint"),
    longLevel,
    pushKmh: data?.push_kmh == null ? null : Number(data.push_kmh),
    light: isLightWeek(localToday().iso),
    lastTest: test?.logged_on ?? null,
  };
}

// finished long runs in a row, without a gap that resets the build
async function loadLongLevel(userId: string): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("cardio_logs")
    .select("logged_on, machine, notes")
    .eq("user_id", userId)
    .eq("session", "long")
    .order("logged_on", { ascending: true })
    .returns<Array<{ logged_on: string; machine: string | null; notes: string | null }>>();
  return ladderLevel(
    sinceLastGap(data ?? [], localToday().iso)
      .filter((r) => r.machine === "runwalk" || r.machine === "test")
      .map((r) => ({ ...r, earned: r.notes === EARNED })),
  );
}

export async function loadLongMinutes(userId: string): Promise<number> {
  return longMinutesAt(isLightWeek(localToday().iso) ? 0 : await loadLongLevel(userId));
}

// everything pickForToday needs, loaded on its own so pages other than
// Today (the cardio library) can show the same fit notes
export async function loadDayContext(userId: string): Promise<DayContext> {
  const supabase = await createClient();
  const local = localToday();
  const yesterday = addDays(local.iso, -1);
  const { data: profile } = await supabase
    .from("profiles")
    .select("active_plan_id")
    .eq("id", userId)
    .maybeSingle<{ active_plan_id: string | null }>();
  type Day = { day_number: number; name: string | null; plan_day_exercises: Array<{ exercise: { name: string } | null }> };
  let today: DayProfile | null = null;
  let tomorrow: DayProfile | null = null;
  if (profile?.active_plan_id) {
    const { data: plan } = await supabase
      .from("workout_plans")
      .select("plan_weeks ( plan_days ( day_number, name, plan_day_exercises ( exercise:exercises ( name ) ) ) )")
      .eq("id", profile.active_plan_id)
      .maybeSingle<{ plan_weeks: Array<{ plan_days: Day[] }> }>();
    const days = (plan?.plan_weeks ?? []).flatMap((w) => w.plan_days);
    const profileOf = (d: Day | undefined) =>
      d ? classifyDay(d.name, d.plan_day_exercises.map((x) => x.exercise?.name ?? "").filter(Boolean)) : null;
    today = profileOf(days.find((d) => d.day_number === local.weekday));
    tomorrow = profileOf(days.find((d) => d.day_number === nextWeekday(local.weekday)));
  }
  const [{ data: logs }, { data: sessions }] = await Promise.all([
    supabase
      .from("cardio_logs")
      .select("logged_on, kind, session")
      .eq("user_id", userId)
      .gte("logged_on", yesterday)
      .returns<Array<{ logged_on: string; kind: string; session: SessionId | null }>>(),
    supabase
      .from("workout_sessions")
      .select("started_at, finished_at, plan_day:plan_days ( name )")
      .eq("user_id", userId)
      .gte("started_at", `${yesterday}T00:00:00Z`)
      .returns<Array<{ started_at: string; finished_at: string | null; plan_day: { name: string | null } | null }>>(),
  ]);
  const hardOn = (day: string) => (logs ?? []).some((r) => r.logged_on === day && sessionOf(r) === "intervals");
  const metconOn = (day: string) =>
    (sessions ?? []).some(
      (x) => x.finished_at && localToday(new Date(x.started_at)).iso === day && /metcon|conditioning/i.test(x.plan_day?.name ?? ""),
    );
  return {
    today,
    tomorrow,
    weekday: local.weekday,
    hardYesterday: hardOn(yesterday) || metconOn(yesterday),
    hardToday: hardOn(local.iso),
  };
}

export async function loadWeekDone(userId: string): Promise<SessionId[]> {
  const supabase = await createClient();
  const local = localToday();
  const { data } = await supabase
    .from("cardio_logs")
    .select("kind, session")
    .eq("user_id", userId)
    .gte("logged_on", weekStart(local))
    .returns<Array<{ kind: string; session: SessionId | null }>>();
  return (data ?? []).map(sessionOf);
}
