import type { DayProfile } from "@/lib/program/day-profile";
import type { Measurement } from "@/lib/display/units-core";

// the cardio plan, built around one goal: run easy at 6:13/km (10:00/mile)
// with your heart rate still low. most of that comes from easy running,
// one interval session a week lifts the ceiling, and the long run builds the engine.
// four sessions a week, done on whatever day and time fits.

export type SessionId = "intervals" | "long" | "strides" | "easy" | "walk";
export type Machine =
  | "run"
  | "runwalk"
  | "creep"
  | "pyramid"
  | "ratio21"
  | "test"
  | "hillsprint"
  | "ratio61"
  | "ratio52"
  | "hills"
  | "fartlek"
  | "negsplit"
  | "bike"
  | "row"
  | "elliptical"
  | "stairs"
  | "walk"
  | "outside";

// the formats that run on a treadmill by speed
export const TREADMILL: Machine[] = ["run", "runwalk", "creep", "pyramid", "ratio21", "ratio61", "ratio52", "hills", "fartlek", "negsplit", "test", "hillsprint"];
export const isTreadmill = (m: Machine) => TREADMILL.includes(m);

// intervalLevel is how many interval sessions were finished at the set
// speed: each one moves the ladder below up a step
export type RunProfile = { maxHr: number; easyPaceS: number; intervalLevel?: number; walkLevel?: number; longLevel?: number; strideLevel?: number; hillLevel?: number; lastTest?: string | null; pushKmh?: number | null; light?: boolean; legsToday?: boolean };
export const DEFAULT_RUN_PROFILE: RunProfile = { maxHr: 190, easyPaceS: 466 };
export const GOAL_EASY_PACE_S = 373;

export const WEEKLY: Exclude<SessionId, "walk">[] = ["intervals", "long", "strides", "easy"];

export const SESSION_TITLES: Record<SessionId, string> = {
  intervals: "Hard intervals",
  long: "Long run",
  strides: "Easy run with strides",
  easy: "Easy run",
  walk: "Hill walk",
};

export const SHORT_TITLES: Record<SessionId, string> = {
  intervals: "Intervals",
  long: "Long",
  strides: "Strides",
  easy: "Easy",
  walk: "Walk",
};

export const MACHINE_NAMES: Record<Machine, string> = {
  run: "Treadmill",
  runwalk: "Run/walk",
  creep: "Creeping ladder",
  pyramid: "Pyramid",
  test: "Repeat test",
  hillsprint: "Hill sprints",
  ratio21: "2:1 run/walk",
  ratio61: "6:1 run/walk",
  ratio52: "2 min repeats",
  hills: "Hill climbs",
  fartlek: "Three speeds",
  negsplit: "Negative split",
  bike: "Bike",
  row: "Rower",
  elliptical: "Elliptical",
  stairs: "Stair climber",
  walk: "Treadmill walk",
  outside: "Outside",
};

// which versions each session has. the long run stays a run (or outside):
// its point is time on your feet.
export const MACHINES_FOR: Record<SessionId, Machine[]> = {
  intervals: ["run", "runwalk", "creep", "pyramid", "ratio52", "hills", "fartlek", "bike", "row", "outside"],
  // run/walk leads: it is the version she looks forward to, and it always
  // reaches 5 km
  long: ["runwalk", "test", "run", "negsplit", "outside"],
  strides: ["run", "hillsprint", "outside"],
  easy: ["runwalk", "run", "ratio21", "ratio61", "elliptical", "bike", "row", "stairs", "outside"],
  walk: ["walk", "stairs", "outside"],
};

// what logs as which kind, for the rest of the app
export const KIND_FOR: Record<SessionId, "intervals" | "long" | "easy" | "walk"> = {
  intervals: "intervals",
  long: "long",
  strides: "easy",
  easy: "easy",
  walk: "walk",
};

// ---------- your numbers ----------

export type Zones = {
  easy: [number, number];
  steady: [number, number];
  hard: [number, number];
  recover: number;
};

export function zonesFor(maxHr: number): Zones {
  const at = (p: number) => Math.round(maxHr * p);
  return {
    easy: [at(0.6), at(0.76)],
    steady: [at(0.82), at(0.88)],
    hard: [at(0.85), at(0.93)],
    recover: at(0.72),
  };
}

// treadmill speeds follow from your easy pace, so they move with you
// ---------- tests and heart rate ----------

// the same run, the same speeds, every six weeks. only the heart rate is
// allowed to change, so a lower number can only mean a fitter heart.
const TEST_EASY_PACE_S = 466;
const TEST_ROUNDS = 11;
// the thursday of a block's last week, the first one after the last test
export function nextTestFrom(lastTest: string): string {
  const thursday = (week: number) => new Date(Date.parse(BLOCKS_FROM) + (week * 7 + 3) * 86_400_000).toISOString().slice(0, 10);
  let week = BLOCK_WEEKS - 1;
  while (thursday(week) <= lastTest) week += BLOCK_WEEKS;
  return thursday(week);
}
// the machine a planned run is done as. the last long run of a
// block is the test. the long run's own ladder waits a week for it.
export function plannedMachine(id: SessionId, lastTest: string | null | undefined, iso: string): Machine {
  if (id === "strides" && isHillWeek(iso)) return "hillsprint";
  return id === "long" && lastTest && iso >= nextTestFrom(lastTest) ? "test" : MACHINES_FOR[id][0];
}
// what a planned run is called on that date
export const plannedTitle = (id: SessionId, iso: string) => (id === "strides" && isHillWeek(iso) ? MACHINE_NAMES.hillsprint : SESSION_TITLES[id]);
export const plannedShortTitle = (id: SessionId, iso: string) => (id === "strides" && isHillWeek(iso) ? "Hills" : SHORT_TITLES[id]);

// an easy run/walk averaging this or less was easy all the way through:
// the average sits about 15 beats under the peaks at the end of each run
export const easyEarnsAt = (maxHr: number) => Math.round(maxHr * 0.69);
const EASY_STEP_KMH = 0.1;
export const kmhOf = (paceS: number) => Math.round((3600 / paceS) * 10) / 10;
// the new easy pace if this run earned one, otherwise null. only the long
// run can: once a week at most, on the run that proves it best
export function easyPaceEarned(log: { session: string | null; machine: string | null; earned: boolean; avgHr: number }, profile: RunProfile): number | null {
  if (!log.earned || log.machine !== "runwalk" || log.session !== "long") return null;
  if (log.avgHr > easyEarnsAt(profile.maxHr) || kmhOf(profile.easyPaceS) >= kmhOf(GOAL_EASY_PACE_S)) return null;
  return Math.round(3600 / (kmhOf(profile.easyPaceS) + EASY_STEP_KMH));
}

export const WALK_KMH = 4.5;
// the push speed is its own number. tied to easy pace, every good easy run
// would quietly make monday harder too
export function speedsFor(easyPaceS: number, pushKmh?: number | null) {
  const easy = 3600 / easyPaceS;
  const r = (n: number) => Math.round(n * 10) / 10;
  return {
    easy: r(easy),
    warm: r(easy * 0.95),
    // a walk, not a jog: heart rate comes down between reps, so the next
    // one can be as good as the last
    recover: WALK_KMH,
    cool: r(easy * 0.9),
    steady: r(easy * 1.1),
    hard: r(pushKmh ?? easy * 1.3),
    stride: r((pushKmh ?? easy * 1.3) * 1.08),
  };
}

// ---------- the interval ladder ----------

// short bursts first. the speed holds while the reps grow from 1 min to
// 3, then it goes up a notch and the reps drop back to 1 min. every step
// fits the same 27 min.
export const INTERVAL_MINUTES = 27;
export const HARD_STEP_KMH = 0.4;
export const INTERVAL_LADDER = [
  { reps: 8, work: 60, rest: 90 },
  { reps: 6, work: 90, rest: 90 },
  { reps: 5, work: 120, rest: 90 },
  { reps: 4, work: 150, rest: 120 },
  { reps: 4, work: 180, rest: 120 },
];

export function intervalRung(easyPaceS: number, level: number, pushKmh?: number | null) {
  const at = Math.max(0, level);
  const index = at % INTERVAL_LADDER.length;
  const lap = Math.floor(at / INTERVAL_LADDER.length);
  const kmh = Math.round((speedsFor(easyPaceS, pushKmh).hard + lap * HARD_STEP_KMH) * 10) / 10;
  return { ...INTERVAL_LADDER[index], index, kmh };
}

// she trains in six week blocks and then switches things up. the switch
// week is the lighter one: new work is tiring enough on its own. nothing
// moves up or down in it. the repeat test lands in the last week of a block.
// the monday block 1 began
const BLOCKS_FROM = "2026-12-21";
const BLOCK_WEEKS = 6;
const planWeek = (iso: string) => Math.floor((Date.parse(iso) - Date.parse(BLOCKS_FROM)) / (7 * 86_400_000));
// the block's number when this is its last week, otherwise null
export function blockEnding(iso: string): number | null {
  const week = planWeek(iso);
  return week >= 0 && week % BLOCK_WEEKS === BLOCK_WEEKS - 1 ? Math.floor(week / BLOCK_WEEKS) + 1 : null;
}
export function isLightWeek(iso: string): boolean {
  const week = planWeek(iso);
  return week > 0 && week % BLOCK_WEEKS === 0;
}
// wednesdays take turns: hill sprints, then flat strides. two in a row of
// the same would wear the same tissue, and the lighter week lands on flat
export function isHillWeek(iso: string): boolean {
  const week = planWeek(iso);
  return week >= 0 && week % 2 === 1;
}
// for anything that swaps between two versions week by week
export const evenPlanWeek = (iso: string) => planWeek(iso) % 2 === 0;
const LIGHT_WHY = "Lighter week on purpose, the first of a new block. This is when the last six weeks turn into fitness. You keep your step, and next week carries on from there.";
const LIGHT_INTERVALS = { reps: 5, work: 60, rest: 90 };
const LIGHT_INTERVAL_MINUTES = 20;
const LIGHT_STRIDES = 4;

// where a ladder stands after these runs, oldest first. finishing one as
// set moves up a step. one that didn't go to plan changes nothing, two in
// a row steps back one, so a bad patch can't leave her stuck at a level
// that's too hard. light weeks and the test don't count either way.
export function ladderLevel(logs: Array<{ logged_on: string; machine: string | null; earned: boolean }>): number {
  let level = 0;
  let misses = 0;
  for (const log of logs) {
    if (isLightWeek(log.logged_on)) continue;
    if (log.earned) {
      level++;
      misses = 0;
    } else if (log.machine !== "test" && ++misses === 2) {
      level = Math.max(0, level - 1);
      misses = 0;
    }
  }
  return level;
}

// turning the speed down or stopping early shows up as missing distance or
// minutes, and then the same step comes round again. judged when the
// session is logged, so a later pace change can't undo an earned step.
const CLEAN_TOLERANCE_KM = 0.1;
export function finishedAsPlanned(id: SessionId, machine: Machine, minutes: number | null, km: number | null, profile: RunProfile): boolean {
  const byTime = (id === "walk" && machine === "walk") || ((id === "long" || id === "easy") && machine === "runwalk");
  const byDistance = ((id === "intervals" || id === "strides") && machine === "run") || machine === "hillsprint";
  if ((!byTime && !byDistance) || profile.light) return false;
  const plan = buildSession(id, machine, profile, { longMinutes: 45, measurement: "metric" });
  // the easy ones are earned by time: slowing down to keep heart rate low
  // is doing them right
  if (byTime) return minutes != null && minutes >= plan.minutes;
  return km != null && km >= sessionKm(plan.steps) - CLEAN_TOLERANCE_KM;
}

// strides get longer first, then quicker
const STRIDE_SECONDS = [20, 25, 30];
const STRIDE_STEP_KMH = 0.4;
export function strideRung(easyPaceS: number, level: number, pushKmh?: number | null) {
  const at = (l: number) => ({
    seconds: STRIDE_SECONDS[l % STRIDE_SECONDS.length],
    kmh: Math.round((speedsFor(easyPaceS, pushKmh).stride + Math.floor(l / STRIDE_SECONDS.length) * STRIDE_STEP_KMH) * 10) / 10,
  });
  const now = at(level);
  const then = at(level + 1);
  return { ...now, next: then.kmh > now.kmh ? `the quick parts go to ${then.kmh} km/h and back to ${then.seconds} s` : `the quick parts are ${then.seconds} s` };
}

// hill sprints: longer first, then one more, then longer again, and only
// then faster. they run at the push speed: the slope makes it a real effort,
// and half a minute turned out too short to be one
const HILL_FIRST = { reps: 6, seconds: 30 };
const HILL_RUNGS = [
  { reps: 6, seconds: 45 },
  { reps: 7, seconds: 45 },
  { reps: 8, seconds: 45 },
  { reps: 6, seconds: 60 },
  { reps: 7, seconds: 60 },
];
const HILL_INCLINE = 6;
const HILL_STEP_KMH = 0.4;
export function hillRung(easyPaceS: number, level: number, pushKmh?: number | null) {
  const at = (l: number) => ({
    ...(l <= 0 ? HILL_FIRST : HILL_RUNGS[(l - 1) % HILL_RUNGS.length]),
    kmh: Math.round((speedsFor(easyPaceS, pushKmh).hard + Math.floor(Math.max(0, l - 1) / HILL_RUNGS.length) * HILL_STEP_KMH) * 10) / 10,
  });
  const now = at(level);
  const then = at(level + 1);
  return { ...now, next: `it's ${then.reps} of ${then.seconds} s${then.kmh > now.kmh ? ` at ${then.kmh} km/h` : ""}` };
}

// the hill walk climbs the same way: 1% steeper each time, then after
// three of those the hills drop back and the belt goes up a notch
const WALK_STEPS = 4;
export function walkRung(level: number) {
  return { extra: level % WALK_STEPS, kmh: Math.round((4.5 + 0.2 * Math.floor(level / WALK_STEPS)) * 10) / 10 };
}

export function formatPace(secondsPerKm: number, m: Measurement): string {
  const s = m === "metric" ? secondsPerKm : secondsPerKm * 1.609344;
  const whole = Math.round(s);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}${m === "metric" ? "/km" : "/mile"}`;
}

// ---------- long run progression ----------

// run/walk with 1 min walks. it grows a round at a time to about 55 min,
// all the morning has room for. after that the time holds and the runs go
// to 4 and then 5 min. it stops there on purpose: longer blocks are where
// it turns dull and heart rate drifts, and from then on the easy pace is
// what improves. every step is over 5 km.
export const LONG_LADDER = [
  { run: 3, rounds: 11 },
  { run: 3, rounds: 12 },
  { run: 3, rounds: 13 },
  { run: 4, rounds: 9 },
  { run: 4, rounds: 10 },
  { run: 5, rounds: 8 },
];
// sunday is a 5k from the start: a shorter one feels like it doesn't count,
// and a run she looks forward to is a run that happens. shorter only in
// the light week.
const EASY_ROUNDS = 11;
const EASY_LIGHT_ROUNDS = 6;
// the easy run is never shorter than this. it gets whole rounds first, and
// the last run stretches or shrinks a little so it ends on the number
const EASY_MIN_KM = 6;
// the faster end you can switch on, always the very last bit of the run
export const PUSH_SECONDS = 180;
const PUSH_NOTCH_S = 30;
const rungMinutes = (r: { run: number; rounds: number }) => 3 + r.run * r.rounds + (r.rounds - 1);
export function longRung(level: number) {
  return LONG_LADDER[Math.min(Math.max(0, level), LONG_LADDER.length - 1)];
}
export function easyRung(light = false) {
  return { run: 3, rounds: light ? EASY_LIGHT_ROUNDS : EASY_ROUNDS };
}
export const longMinutesAt = (level: number) => rungMinutes(longRung(level));

// weeks away undo some of it, so after a gap the build starts over
export const LONG_GAP_DAYS = 21;
export function sinceLastGap<T extends { logged_on: string }>(logs: T[], todayIso: string): T[] {
  const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;
  let from = 0;
  for (let i = 1; i < logs.length; i++) if (days(logs[i - 1].logged_on, logs[i].logged_on) > LONG_GAP_DAYS) from = i;
  const last = logs[logs.length - 1];
  return !last || days(last.logged_on, todayIso) > LONG_GAP_DAYS ? [] : logs.slice(from);
}
// ---------- the sessions ----------

// hill: set on the hill walk, where the slope is the plan and the speed
// comes second
export type Step = { label: string; sub: string; seconds: number; level: number; hill?: { kind: HillKind; incline: number; kmh: number; note: string } };
// what a change on the hill walk carries over to: climbs to climbs, flats to
// flats, and the warm-up and cool-down keep theirs to themselves
export type HillKind = "climb" | "flat" | "ease";

export type Session = {
  id: SessionId;
  machine: Machine;
  title: string;
  minutes: number;
  goal: string;
  why: string;
  // the structure in one plain sentence
  plain: string;
  steps: Step[];
  // the same session with a faster last run, when it's allowed one
  finish?: Step[];
  // for outside: what to do, in words
  outside: string[];
};

type Effort = "warm" | "easy" | "recover" | "steady" | "hard" | "stride" | "cool";

const LEVEL: Record<Effort, number> = { cool: 2, recover: 2, easy: 3, warm: 3, steady: 6, hard: 9, stride: 8 };

// the run/walk ladders cover at least 5 km. the plain treadmill sessions
// are time-boxed instead: they share the morning with a lift, core and a
// stretch, so each one has a fixed length that fits before 6:10.
export const MIN_RUN_KM = 5;

export function sessionKm(steps: Array<{ label: string; seconds: number }>): number {
  return steps.reduce((km, st) => {
    const m = st.label.match(/^([\d.]+)\s*km\/h/);
    return km + (m ? (Number(m[1]) * st.seconds) / 3600 : 0);
  }, 0);
}

export function buildSession(
  id: SessionId,
  machine: Machine,
  profile: RunProfile,
  opts: { longMinutes: number; measurement: Measurement },
): Session {
  const z = zonesFor(profile.maxHr);
  const v = speedsFor(profile.easyPaceS, profile.pushKmh);
  const hr = (e: Effort) =>
    e === "hard" || e === "stride"
      ? `HR ${z.hard[0]} to ${z.hard[1]}`
      : e === "steady"
        ? `HR ${z.steady[0]} to ${z.steady[1]}`
        : e === "recover"
          ? `HR down toward ${z.recover}`
          : `HR under ${z.easy[1]}`;

  const word: Record<Effort, string> = {
    warm: "Easy",
    easy: "Easy",
    recover: "Recover",
    steady: "Steady",
    hard: "Hard",
    stride: "Quick",
    cool: "Easy",
  };
  const detail: Record<Effort, string> = {
    warm: "warming up",
    easy: "you could talk",
    recover: "walk it off",
    steady: "a few words at a time",
    hard: "8 of 10, a push you can repeat",
    stride: "quick and relaxed, not a sprint",
    cool: "bring it down",
  };
  const bySpeed = isTreadmill(machine) || machine === "row";

  // the big number on the timer: a speed when the machine shows one,
  // otherwise the effort itself
  const label = (e: Effort): string => {
    if (isTreadmill(machine)) {
      const kmh = { warm: v.warm, easy: v.easy, recover: v.recover, steady: v.steady, hard: v.hard, stride: v.stride, cool: v.cool }[e];
      return `${kmh} km/h`;
    }
    if (machine === "row") {
      const spm = { warm: 18, easy: 20, recover: 18, steady: 22, hard: 26, stride: 28, cool: 18 }[e];
      return `${spm} spm`;
    }
    return word[e];
  };
  // the effort word goes in the line below only when the big label is a number
  const feel = (e: Effort) => (bySpeed ? `${word[e]}, ${detail[e]}` : detail[e][0].toUpperCase() + detail[e].slice(1));
  const step = (e: Effort, minutes: number): Step => ({
    label: label(e),
    sub: `${feel(e)}. ${hr(e)}`,
    seconds: Math.round(minutes * 60),
    level: LEVEL[e],
  });
  const pace = (s: number) => formatPace(s, opts.measurement);
  const easyPace = pace(profile.easyPaceS);
  const steadyPace = pace(profile.easyPaceS / 1.1);

  const r1 = (n: number) => Math.round(n * 10) / 10;
  const easyKmh = 3600 / profile.easyPaceS;
  const walkStep = (minutes: number, sub = `Walk it off. ${hr("recover")}`): Step => ({
    label: "4.5 km/h",
    sub,
    seconds: Math.round(minutes * 60),
    level: 2,
  });
  const runAt = (kmh: number, minutes: number, sub: string, level: number): Step => ({
    label: `${r1(kmh)} km/h`,
    sub,
    seconds: Math.round(minutes * 60),
    level,
  });
  const km = (steps: Step[]) => r1(sessionKm(steps));

  // ----- easy run/walk ratios: steady easy pace, walks at a fixed ratio -----
  if (id === "easy" && (machine === "ratio21" || machine === "ratio61")) {
    const run = machine === "ratio21" ? 2 : 6;
    const steps: Step[] = [walkStep(3, `Warm-up walk. ${hr("easy")}`)];
    let rounds = 0;
    while (sessionKm(steps) < MIN_RUN_KM || rounds < 4) {
      rounds++;
      steps.push(runAt(easyKmh, run, `Run ${rounds}. Easy, ${hr("easy")}`, 3));
      steps.push(walkStep(1, `Walk. ${hr("easy")}`));
    }
    return {
      id,
      machine,
      title: `${run}:1 run/walk`,
      minutes: Math.round(steps.reduce((n, st) => n + st.seconds, 0) / 60),
      goal: "Aerobic base",
      plain: `3 min walk, then ${rounds} rounds of run ${run} min at ${r1(easyKmh)} km/h, walk 1 min. About ${km(steps)} km.`,
      why:
        run === 2
          ? "Short runs, lots of walks. The gentlest way to get 5 km of easy running in, good for a tired day."
          : "Long runs with a short reset. Close to a steady easy run, with just enough walking to keep the heart rate honest.",
      steps,
      outside: [`Run ${run} min at ${easyPace}, walk 1 min, repeat for 5 km.`, `Heart rate under ${z.easy[1]} on the runs.`],
    };
  }

  // the other ways to do the hard session. all short reps in about the same
  // 27 min, all built from the ladder's speed so they rise with it
  const top = intervalRung(profile.easyPaceS, profile.intervalLevel ?? 0, profile.pushKmh).kmh;
  const shortReps = (reps: Array<{ kmh: number; minutes: number; rest: number; incline?: number }>): Step[] => [
    step("warm", 5),
    ...reps.flatMap((rep, i): Step[] => {
      const sub = `${i + 1} of ${reps.length}. ${rep.minutes < 1 ? "Quick and light" : "A push you can repeat"}. ${hr("hard")}`;
      const work = runAt(rep.kmh, rep.minutes, sub, rep.incline ? 5 + rep.incline / 1.5 : rep.kmh >= top ? 9 : 7);
      if (rep.incline) work.label += `, ${rep.incline}%`;
      const rest = i < reps.length - 1 ? step("recover", rep.rest) : step("cool", 3);
      if (rep.incline) rest.label += ", 0%";
      return [work, rest];
    }),
  ];
  const minutesOf = (steps: Step[]) => Math.round(steps.reduce((n, st) => n + st.seconds, 0) / 60);

  if (id === "intervals" && machine === "pyramid") {
    const lengths = [0.5, 1, 1.5, 2, 1.5, 1, 0.5];
    const steps = shortReps(lengths.map((len) => ({ kmh: top + 0.4 - (len - 0.5) * 0.4, minutes: len, rest: 1.5 })));
    return {
      id, machine, title: "Pyramid", minutes: minutesOf(steps), goal: "VO2 max, pacing",
      plain: `5 min easy, then pushes of 0.5, 1, 1.5, 2, 1.5, 1 and 0.5 min with 1.5 min easy between. ${r1(top + 0.4)} km/h on the shortest, ${r1(top - 0.2)} on the longest.`,
      why: "Teaches you to match speed to distance, so you stop starting too fast. The speeds rise with your interval ladder.",
      steps,
      outside: ["Pushes of 0.5, 1, 1.5, 2, 1.5, 1, 0.5 min with 1.5 min easy between."],
    };
  }

  if (id === "intervals" && machine === "ratio52") {
    const steps = shortReps(Array.from({ length: 6 }, () => ({ kmh: top - 0.6, minutes: 2, rest: 1 })));
    return {
      id, machine, title: "2 min repeats", minutes: minutesOf(steps), goal: "Threshold",
      plain: `5 min easy, then 6 pushes of 2 min at ${r1(top - 0.6)} km/h with only 1 min easy between.`,
      why: "A little slower than your ladder speed, with short rests. It teaches you to hold a strong pace, which is what makes the easy pace drop.",
      steps,
      outside: [`6 x 2 min at about ${pace(3600 / (top - 0.6))}, 1 min easy between.`],
    };
  }

  if (id === "intervals" && machine === "hills") {
    const climbs = [2, 3, 4, 5, 5, 4, 3];
    const steps = shortReps(climbs.map((incline) => ({ kmh: easyKmh, minutes: 1.5, rest: 1.5, incline })));
    return {
      id, machine, title: "Hill climbs", minutes: minutesOf(steps), goal: "Strength, VO2 max",
      plain: `5 min easy, then 7 climbs of 1.5 min at ${r1(easyKmh)} km/h on ${climbs.join(", ")}%, with 1.5 min flat between.`,
      why: "Gets your heart working hard at an easy speed. Builds the leg strength for faster running without the pounding.",
      steps,
      outside: ["7 climbs of 1.5 min on a gentle hill, easy jog down between."],
    };
  }

  if (id === "intervals" && machine === "fartlek") {
    const set = [
      { kmh: top + 0.8, minutes: 0.5, rest: 1 },
      { kmh: top, minutes: 1, rest: 1 },
      { kmh: top - 0.6, minutes: 1.5, rest: 1.5 },
    ];
    const steps = shortReps([...set, ...set, ...set]);
    return {
      id, machine, title: "Three speeds", minutes: minutesOf(steps), goal: "VO2 max, changing pace",
      plain: `5 min easy, then 3 rounds of 0.5 min at ${r1(top + 0.8)}, 1 min at ${r1(top)} and 1.5 min at ${r1(top - 0.6)} km/h, easy between each.`,
      why: "The half minute gets your legs used to the next speed up before you have to hold it. The longer ones build the fitness to hold it.",
      steps,
      outside: ["3 rounds of 0.5 min fast, 1 min hard, 1.5 min strong. Easy jog between each."],
    };
  }

  // ----- negative split: the second half quicker than the first -----
  if (id === "long" && machine === "negsplit") {
    const total = opts.longMinutes;
    const half = Math.round(total / 2);
    const steps: Step[] = [
      runAt(easyKmh * 0.95, half, `First half, easy. ${hr("easy")}`, 3),
      runAt(easyKmh * 1.04, total - half - 5, `Second half, a little quicker. ${hr("steady")}`, 5),
      runAt(easyKmh * 1.1, 5, `Last 5 min, strong finish. ${hr("steady")}`, 7),
    ];
    return {
      id,
      machine,
      title: `Negative split, ${total} min`,
      minutes: total,
      goal: "Aerobic engine, pacing",
      plain: `${half} min easy at ${r1(easyKmh * 0.95)} km/h, then ${total - half - 5} min at ${r1(easyKmh * 1.04)}, then 5 min at ${r1(easyKmh * 1.1)}. About ${km(steps)} km.`,
      why: "Starting slower than feels natural and finishing quicker is how long runs are meant to go. It trains patience and a strong finish.",
      steps,
      outside: [`First half at ${easyPace} or slower. Second half quicker, last 5 min around ${steadyPace}.`],
    };
  }

  // run/walk intervals: 4 min runs that climb every minute, 3 min walks.
  // "runwalk" restarts the climb each round and goes up in big steps.
  // "creep" keeps climbing in small steps across the whole session.
  if (id === "intervals" && (machine === "runwalk" || machine === "creep")) {
    const start = r1(easyKmh * (machine === "runwalk" ? 1.05 : 1));
    const rounds = 4;
    const speedAt = (round: number, minute: number) =>
      machine === "runwalk" ? r1(start + 0.5 * minute) : r1(start + 0.1 * (round * 2 + minute));
    const steps: Step[] = [{ label: "4.5 km/h", sub: `Warm-up walk. ${hr("easy")}`, seconds: 120, level: 2 }];
    for (let round = 0; round < rounds; round++) {
      for (let minute = 0; minute < 4; minute++) {
        const kmh = speedAt(round, minute);
        const last = minute === 3;
        steps.push({
          label: `${kmh} km/h`,
          sub: `Run ${round + 1} of ${rounds}, minute ${minute + 1}.${last ? ` Top step. ${hr("hard")}` : ""}`,
          seconds: 60,
          level: 5 + minute + (machine === "creep" ? Math.round(round / 2) : 0),
        });
      }
      steps.push({
        label: "4.5 km/h",
        sub: round < rounds - 1 ? `Walk it off. ${hr("recover")}` : "Cool-down walk",
        seconds: 180,
        level: 2,
      });
    }
    const fastest = speedAt(rounds - 1, 3);
    return {
      id,
      machine,
      title: machine === "runwalk" ? "Climbing 4s" : "Creeping ladder",
      minutes: 2 + rounds * 7,
      goal: "VO2 max, speed",
      plain:
        machine === "runwalk"
          ? `2 min walk, then ${rounds} rounds: run 4 min stepping up each minute (${start} to ${speedAt(0, 3)} km/h), walk 3 min. About ${r1(sessionKm(steps))} km.`
          : `2 min walk, then ${rounds} rounds of run 4 min, walk 3 min. Each run climbs 0.1 km/h a minute and starts 0.2 quicker than the run before, ${start} to ${fastest} km/h. About ${r1(sessionKm(steps))} km.`,
      why:
        machine === "runwalk"
          ? "Each run climbs to a hard top minute, then the walk resets you. That makes a real interval session with a target every single minute."
          : "Every round starts a touch quicker, so the last one is past what you'd pick on your own. The walks make it possible.",
      steps,
      outside: [
        `2 min walk, then ${rounds} rounds of run 4 min, walk 3 min.`,
        machine === "runwalk"
          ? `Each run starts easy and gets quicker every minute, finishing hard (HR ${z.hard[0]} to ${z.hard[1]}).`
          : `Make every running minute a touch quicker than the one before, through all ${rounds} rounds. The last round should be hard (HR ${z.hard[0]} to ${z.hard[1]}).`,
      ],
    };
  }

  if (id === "intervals") {
    // 27 min after a lift: 6 easy, the reps, and whatever is left to cool down
    const level = profile.intervalLevel ?? 0;
    const full = intervalRung(profile.easyPaceS, level, profile.pushKmh);
    const rung = profile.light ? { ...full, ...LIGHT_INTERVALS } : full;
    const next = intervalRung(profile.easyPaceS, level + 1, profile.pushKmh);
    const clock = (sec: number) => `${sec / 60} min`;
    const used = 360 + rung.reps * rung.work + (rung.reps - 1) * rung.rest;
    const minutes = profile.light ? LIGHT_INTERVAL_MINUTES : INTERVAL_MINUTES;
    const cool = minutes * 60 - used;
    const steps = [step("warm", 6)];
    for (let i = 0; i < rung.reps; i++) {
      const hard = step("hard", rung.work / 60);
      steps.push({
        ...hard,
        label: isTreadmill(machine) ? `${rung.kmh} km/h` : hard.label,
        sub: `${i + 1} of ${rung.reps}. ${hard.sub}`,
      });
      steps.push(i < rung.reps - 1 ? step("recover", rung.rest / 60) : step("cool", cool / 60));
    }
    const nextUp =
      next.kmh > rung.kmh
        ? `the speed goes to ${next.kmh} km/h and the reps drop back to ${clock(next.work)}`
        : `it becomes ${next.reps} x ${clock(next.work)} at the same speed`;
    return {
      id,
      machine,
      title: SESSION_TITLES.intervals,
      minutes,
      goal: "VO2 max",
      plain: `6 min easy, then ${rung.reps} pushes of ${clock(rung.work)}${machine === "run" ? ` at ${rung.kmh} km/h` : ""} with ${clock(rung.rest)} ${isTreadmill(machine) || machine === "outside" ? "walking" : "easy"} between, then ${clock(cool)} easy.`,
      why: profile.light
        ? LIGHT_WHY
        : machine === "run"
          ? `Step ${rung.index + 1} of ${INTERVAL_LADDER.length} at ${rung.kmh} km/h. Finish at this speed and next time ${nextUp}. Turn it down and you get this step again.`
          : "Short pushes raise the ceiling on how much oxygen you can use. A higher ceiling makes every easier pace feel easier.",
      steps,
      outside: [
        `6 min easy (${easyPace}, HR under ${z.easy[1]}).`,
        `${rung.reps} pushes of ${clock(rung.work)}, around ${pace(3600 / rung.kmh)}. Heart rate lags on short reps, so go by feel.`,
        `${clock(rung.rest)} walk between, until HR drops toward ${z.recover}.`,
        `${clock(cool)} easy to finish. A gentle hill for the pushes works well too.`,
      ],
    };
  }

  // run/walk: easy the whole way, each run a notch quicker than the last.
  // the walks keep the heart rate down, the climb gives you something to chase
  if (id === "long" ? machine === "runwalk" || machine === "test" : id === "easy" && machine === "runwalk") {
    const test = machine === "test";
    const level = profile.light || id === "easy" ? 0 : (profile.longLevel ?? 0);
    const at = id === "long" ? longRung : () => easyRung(profile.light);
    const { run, rounds: setRounds } = test ? { run: 3, rounds: TEST_ROUNDS } : at(level);
    const next = at(level + 1);
    const base = test ? 3600 / TEST_EASY_PACE_S : easyKmh;
    const toSix = id === "easy" && !profile.light;
    const kmIn = (n: number) => (base * run * n + WALK_KMH * (n + 2)) / 60;
    const toFit = Math.round((EASY_MIN_KM * 60 - WALK_KMH * 2) / (base * run + WALK_KMH));
    const rounds = toSix && kmIn(setRounds) < EASY_MIN_KM ? Math.max(setRounds, toFit) : setRounds;
    const ramp = (i: number) => r1(base * (0.92 + (0.16 * i) / Math.max(1, rounds - 1)));
    const walkStep = (minutes: number): Step => ({ label: `${WALK_KMH} km/h`, sub: `Walk it off. ${hr("easy")}`, seconds: minutes * 60, level: 2 });
    const steps: Step[] = [walkStep(3)];
    for (let i = 0; i < rounds; i++) {
      steps.push({ label: `${ramp(i)} km/h`, sub: `Run ${i + 1} of ${rounds}. Easy, ${hr("easy")}`, seconds: run * 60, level: 3 + Math.round((2 * i) / Math.max(1, rounds - 1)) });
      if (i < rounds - 1) steps.push(walkStep(1));
    }
    const last = steps[steps.length - 1];
    const fitted = rounds !== setRounds || (toSix && kmIn(setRounds) < EASY_MIN_KM);
    const short = fitted ? EASY_MIN_KM - sessionKm(steps) : 0;
    if (fitted) last.seconds += Math.ceil((short * 3600) / ramp(rounds - 1));
    const total = Math.round(steps.reduce((n, st) => n + st.seconds, 0) / 60);
    // only the sunday run gets a push at the end. the long run's heart rate
    // decides the easy pace, and the test has to be the same every time
    const pieces = PUSH_SECONDS / PUSH_NOTCH_S;
    const before = last.seconds - PUSH_SECONDS;
    const finish =
      id === "easy" && !profile.light
        ? [
            ...steps.slice(0, -1),
            ...(before > 0 ? [{ ...last, seconds: before }] : []),
            ...Array.from({ length: pieces }, (_, i): Step => ({
              label: `${r1(ramp(rounds - 1) + 0.1 * (i + 1))} km/h`,
              sub: `3 min push, ${i + 1} of ${pieces}`,
              seconds: PUSH_NOTCH_S,
              level: 6,
            })),
          ]
        : undefined;
    const nextUp =
      next.run === run && next.rounds === setRounds
        ? toSix
          ? `It stays at ${EASY_MIN_KM} km. Your easy pace is what goes up.`
          : "The time stays the same from here. Your easy pace is what goes up."
        : next.run > run
          ? `Finish it and next time the runs go from ${run} to ${next.run} min.`
          : `Finish it and next time you get one more round, ${rungMinutes(next)} min.`;
    return {
      id,
      machine,
      title: test ? "Repeat test" : id === "long" ? "Long run/walk" : "Easy run/walk",
      minutes: total,
      goal: id === "long" ? "Aerobic engine" : "Aerobic base",
      plain: `3 min walk, then ${rounds} rounds of ${run} min running and 1 min walking.${fitted ? ` The last run is ${Math.floor(last.seconds / 60)}:${String(last.seconds % 60).padStart(2, "0")}, to end on ${EASY_MIN_KM} km.` : ""} Each run a notch quicker, ${ramp(0)} to ${ramp(rounds - 1)} km/h, easy the whole way. About ${r1(sessionKm(steps))} km.`,
      why: test
        ? "The exact run you did on 25 December, every six weeks. Keep the speeds as they are and compare the average heart rate. Lower means a stronger heart and lungs."
        : profile.light
          ? LIGHT_WHY
          : `${id === "long" ? "The run that does the most for your easy pace." : "More easy minutes, which is what moves your easy pace."} Slow down if heart rate passes ${z.easy[1]}, that still counts. ${nextUp}`,
      steps,
      finish,
      outside: [
        `3 min walk, then ${rounds} rounds of run ${run} min, walk 1 min.`,
        `Start slower than ${easyPace} and make each run a little quicker. Heart rate under ${z.easy[1]} the whole way.`,
      ],
    };
  }

  if (id === "long") {
    const total = opts.longMinutes;
    return {
      id,
      machine,
      title: `${SESSION_TITLES.long}, ${total} min`,
      minutes: total,
      goal: "Aerobic engine",
      plain: `${total - 10} min easy, then the last 10 min steady.`,
      why: "Steady on purpose. Time on your feet at an easy effort moves your easy pace toward 6:13/km, and it grows 5 min at a time. The quicker last 10 minutes teaches you to run well when you're tired.",
      steps: [step("easy", total - 10), step("steady", 10)],
      outside: [
        `${total - 10} min easy at ${easyPace} or slower. If HR goes over ${z.easy[1]}, slow down or walk a few steps. That is the whole trick.`,
        `Last 10 min steady, around ${steadyPace}, HR ${z.steady[0]} to ${z.steady[1]}.`,
        "Flat or rolling route. Bring water if it's over an hour.",
      ],
    };
  }

  if (id === "strides" && machine === "hillsprint") {
    // about 25 min. the slope is set once, during a walk, and stays up for the
    // walks between: a belt can't tilt up and down every half minute
    const { reps: full, seconds: sprint, kmh, next } = hillRung(profile.easyPaceS, profile.hillLevel ?? 0, profile.pushKmh);
    const reps = profile.light ? LIGHT_STRIDES : full;
    const slope = `, ${HILL_INCLINE}%`;
    const uphillWalk = (minutes: number, sub: string): Step => ({ label: `${WALK_KMH} km/h${slope}`, sub, seconds: minutes * 60, level: 3 });
    const steps: Step[] = [step("warm", 5), uphillWalk(1, "Set the incline to 6% and leave it there")];
    for (let i = 0; i < reps; i++) {
      steps.push({ label: `${kmh} km/h${slope}`, sub: `Sprint ${i + 1} of ${reps}. Strong and tall, short quick steps`, seconds: sprint, level: 9 });
      steps.push(uphillWalk(1.5, "Walk it all the way off"));
    }
    // whole minutes in total, with at least 3 easy ones to come down in
    const before = 6 + (reps * (sprint + 90)) / 60;
    const minutes = Math.max(25, Math.ceil(before + 5));
    const flat = minutes - 2 - before;
    steps.push(step("easy", flat), step("cool", 2));
    return {
      id,
      machine,
      title: "Hill sprints",
      minutes,
      goal: "Leg power, speed",
      plain: `5 min easy, then set the incline to ${HILL_INCLINE}% and leave it. ${reps} sprints of ${sprint} s at ${kmh} km/h with 1.5 min walking between. Back to flat for ${r1(flat + 2)} min easy.`,
      why: profile.light ? LIGHT_WHY : `Strength for running: more power in every step, with less pounding than sprinting flat. The long walks are part of it, each sprint should be as good as the first. Finish it as set and next time ${next}.`,
      steps,
      outside: [`${reps} x ${sprint} s strong uphill, walk back down between.`],
    };
  }

  if (id === "strides") {
    // 25 min in small pieces: 5 easy, six rounds of easy / quick / walk
    const { seconds: quick, kmh, next } = strideRung(profile.easyPaceS, profile.strideLevel ?? 0, profile.pushKmh);
    const rounds = profile.light ? LIGHT_STRIDES : 6;
    const steps = [step("warm", 5)];
    for (let i = 0; i < rounds; i++) {
      steps.push(step("easy", 2));
      const burst = step("stride", quick / 60);
      steps.push({ ...burst, label: isTreadmill(machine) ? `${kmh} km/h` : burst.label, sub: `${i + 1} of ${rounds}. Quick and relaxed, tall, light feet` });
      steps.push(step("recover", (60 - quick) / 60));
    }
    steps.push(step("cool", 2));
    return {
      id,
      machine,
      title: SESSION_TITLES.strides,
      minutes: 7 + rounds * 3,
      goal: "Running form, leg speed",
      plain: `5 min easy, then ${rounds} rounds: 2 min easy, ${quick} s quick${machine === "run" ? ` at ${kmh} km/h` : ""}, ${60 - quick} s walk. 2 min easy to finish.${machine === "run" ? ` About ${r1(sessionKm(steps))} km.` : ""}`,
      why: profile.light ? LIGHT_WHY : `Gets your legs used to faster running while it's too short to hurt, so Monday's pushes feel slower. Finish it as set and next time ${next}.`,
      steps,
      outside: [
        `5 min easy, HR under ${z.easy[1]}.`,
        `${rounds} rounds: 2 min easy at ${easyPace}, ${quick} s quick and smooth, ${60 - quick} s walk.`,
        "2 min easy to finish.",
      ],
    };
  }

  if (id === "easy") {
    // 25 min after the lift or the sunday mobility session
    const easyMinutes = 20;
    const easySteps = [step("warm", 5), step("easy", easyMinutes)];
    return {
      id,
      machine,
      title: machine === "run" || machine === "outside" ? SESSION_TITLES.easy : `Easy ${MACHINE_NAMES[machine].toLowerCase()}`,
      minutes: easyMinutes + 5,
      goal: "Aerobic base",
      plain: `5 min warm-up, then ${easyMinutes} min easy. Nothing hard.${machine === "run" ? ` About ${Math.round(sessionKm(easySteps) * 10) / 10} km.` : ""}`,
      why:
        machine === "run" || machine === "outside"
          ? `Steady on purpose. This is the run that moves your easy pace toward ${pace(GOAL_EASY_PACE_S)}, and it only works if heart rate stays under ${z.easy[1]}. When it does for the whole run, the pace goes up.`
          : "Same easy aerobic work without the impact, for days your legs need a break.",
      steps: easySteps,
      outside: [
        `25 min at ${easyPace} or slower. Keep HR under ${z.easy[1]}, even if that means walking up hills.`,
        "You should be able to talk in full sentences the whole way.",
      ],
    };
  }

  // walk on the stair climber: steady, easy zone, no rails. a bonus
  // session, not training load, so it stays short and flat in effort
  if (machine === "stairs") {
    const stairs: Step[] = [
      { label: "Easy", sub: `Slow steps, find the rhythm. ${hr("warm")}`, seconds: 300, level: 2 },
      { label: "Steady, easy zone", sub: `Flat foot on each step, hands light on the rails. ${hr("easy")}`, seconds: 1200, level: 3 },
      { label: "Easy", sub: `Slow it down. ${hr("warm")}`, seconds: 300, level: 2 },
    ];
    return {
      id,
      machine,
      title: "Stair climb, easy",
      minutes: 30,
      goal: "Recovery, glutes",
      plain: "5 min easy, 20 min steady in the easy zone, 5 min easy. One step rate you can hold without the rails.",
      why: "Low impact and glute heavy. Stays easy on purpose: on a leg day or the day before a run, hard stairs is a fourth leg exercise.",
      steps: stairs,
      outside: ["30 min of stairs or a steep hill, easy effort.", "No pace goal."],
    };
  }

  // walk: hill intervals. something changes every couple of minutes, and
  // the hills stay lower on a day the legs have already lifted
  const walkLevel = profile.walkLevel ?? 0;
  const rung = walkRung(walkLevel);
  const next = walkRung(walkLevel + 1);
  const climbs = (profile.legsToday ? [4, 5, 6, 8, 6, 5] : [6, 8, 10, 12, 10, 8]).map((inc) => inc + rung.extra);
  const flat = r1(rung.kmh + 0.5);
  const walk: Step[] = [{ label: "2%", sub: `Warm-up. ${rung.kmh} km/h. ${hr("easy")}`, seconds: 180, level: 2, hill: { kind: "ease", incline: 2, kmh: rung.kmh, note: `Warm-up. ${hr("easy")}` } }];
  climbs.forEach((inc, i) => {
    walk.push({ label: `${inc}%`, sub: `Climb ${i + 1} of ${climbs.length}. ${rung.kmh} km/h, hands off the rails. ${hr("easy")}`, seconds: 120, level: Math.min(9, inc), hill: { kind: "climb", incline: inc, kmh: rung.kmh, note: `Climb ${i + 1} of ${climbs.length}, hands off the rails. ${hr("easy")}` } });
    const last = i === climbs.length - 1;
    walk.push({ label: "1%", sub: last ? `Cool down. ${rung.kmh} km/h` : `Flat and brisk. ${flat} km/h`, seconds: last ? 150 : 90, level: 2, hill: { kind: last ? "ease" : "flat", incline: 1, kmh: last ? rung.kmh : flat, note: last ? "Cool down" : "Flat and brisk" } });
  });
  const nextUp = next.kmh > rung.kmh ? `the belt goes to ${next.kmh} km/h and the hills drop back` : "every hill is 1% steeper";
  return {
    id,
    machine,
    title: "Hill walk intervals",
    minutes: minutesOf(walk),
    goal: "Aerobic base, glutes",
    plain: `3 min warm-up, then 6 climbs of 2 min at ${climbs.join(", ")}% with 1.5 min flat between, then 2.5 min to cool down.`,
    why: `Builds the same low heart rate engine as easy running, without the impact. Finish it and next time ${nextUp}.${profile.legsToday ? " Lower hills today because your legs have already lifted." : ""}`,
    steps: walk,
    outside: ["25 min brisk walk. Push up every hill, ease off on the flats.", `Heart rate under ${z.easy[1]}.`],
  };
}

// ---------- which session suits today ----------

export type DayContext = {
  // today's run was chosen by hand, not by the plan
  chosen?: boolean;
  today: DayProfile | null;
  tomorrow: DayProfile | null;
  // 1 = monday ... 7 = sunday
  weekday: number;
  // hard cardio or a metcon yesterday
  hardYesterday: boolean;
  // hard cardio already logged today
  hardToday: boolean;
  // the week's runs as they stand after any changes, weekday to session.
  // the fixed PLANNED_RUN is the fallback
  plan?: Record<number, SessionId | null>;
};

export type Fit = { ok: boolean; note: string; machine: Machine };

function legWord(p: DayProfile): string {
  if (p.kind === "hinge") return "deadlift day";
  if (p.kind === "squat") return "squat day";
  return "a leg day";
}

export function fitFor(id: SessionId, ctx: DayContext): Fit {
  const { today, tomorrow } = ctx;
  const metconToday = today?.kind === "metcon";
  const legsToday = !!today?.heavyLegs;
  const legsTomorrow = !!tomorrow?.heavyLegs;

  if (id === "intervals") {
    if (metconToday) return { ok: false, note: "This morning's metcon was today's hard session.", machine: "bike" };
    if (ctx.hardToday) return { ok: false, note: "You've already gone hard today.", machine: "bike" };
    if (tomorrow?.kind === "metcon") return { ok: false, note: "Tomorrow's metcon is hard too. Two in a row is a lot.", machine: "bike" };
    if (ctx.hardYesterday) return { ok: false, note: "You went hard yesterday. Give it a day.", machine: "bike" };
    if (legsToday)
      return { ok: true, note: `On the bike or rower after this morning's ${today!.kind === "squat" ? "squats" : "deadlifts"}. Run it if your legs feel fresh.`, machine: "bike" };
    // the night between the intervals and a leg day is the trade the week
    // makes to keep the long run off interval legs
    if (legsTomorrow) return { ok: true, note: `Tomorrow is ${legWord(tomorrow!)}, so hit the reps, don't bury yourself.`, machine: "run" };
    return { ok: true, note: "Your legs are free and it's been a couple of days since you went hard.", machine: "run" };
  }

  if (id === "long") {
    if (metconToday || legsToday) return { ok: false, note: "Your legs worked hard this morning. Save the long run for a fresh day.", machine: "runwalk" };
    if (legsTomorrow) return { ok: false, note: `Tomorrow is ${legWord(tomorrow!)}. A long run today costs you there.`, machine: "runwalk" };
    const weekend = ctx.weekday >= 6;
    return { ok: true, note: weekend ? "A free weekend day is made for it." : "Fits today if you have the time.", machine: "runwalk" };
  }

  if (id === "strides" || id === "easy") {
    if (metconToday) return { ok: true, note: "Keep it gentle after the metcon. The elliptical or bike is kinder.", machine: "elliptical" };
    if (legsToday) {
      return id === "strides"
        ? { ok: false, note: "Strides want fresh legs. Better on a day without leg lifting.", machine: "run" }
        : { ok: true, note: "No impact after this morning's legs, same easy work.", machine: "elliptical" };
    }
    return { ok: true, note: legsTomorrow ? "Easy keeps your legs fresh for tomorrow." : "Easy running builds your base.", machine: id === "easy" ? "runwalk" : "run" };
  }

  return { ok: true, note: "Always fine. Movement without fatigue.", machine: "walk" };
}

// the week's open sessions in the order today should try them
export function pickForToday(
  done: SessionId[],
  ctx: DayContext,
): { pick: SessionId; fit: Fit; options: Array<{ id: SessionId; fit: Fit }> } {
  const remaining: SessionId[] = WEEKLY.filter((id) => !done.includes(id));
  // the planned run for today leads. a run missed earlier in the week
  // comes next, so it can be caught up on a free day. then the rest.
  const week = ctx.plan ?? PLANNED_RUN;
  const planned = week[ctx.weekday] ?? null;
  const missed = Object.entries(week)
    .filter(([d, id]) => Number(d) < ctx.weekday && id && remaining.includes(id))
    .map(([, id]) => id as SessionId);
  const fallback: SessionId[] = ["intervals", "strides", "easy", "long"];
  const order = [...new Set<SessionId>([...(planned ? [planned] : []), ...missed, ...fallback])];
  const ranked = order.filter((id) => remaining.includes(id));
  const options = [...ranked, "walk" as SessionId].map((id) => {
    const fit = fitFor(id, ctx);
    const when = id === planned ? "Today's run." : missed.includes(id) ? "Missed earlier this week." : null;
    return { id, fit: when ? { ...fit, note: `${when} ${fit.note}` } : fit };
  });

  // on a day with no run planned the walk leads, unless there's a missed
  // run that fits. a metcon morning was the day's hard work either way.
  // a run you picked by hand for today is the run, whatever the notes say
  if (ctx.chosen && planned) {
    const fit = { ...fitFor(planned, ctx), ok: true, note: "Your pick for today." };
    return { pick: planned, fit, options: [{ id: planned, fit }, ...options.filter((o) => o.id !== planned)] };
  }
  const first = options.find((o) => o.fit.ok && o.id !== "walk");
  const pick: SessionId =
    planned === "walk" || ctx.today?.kind === "metcon" ? "walk" : first && (planned || missed.includes(first.id)) ? first.id : "walk";
  const chosen = options.find((o) => o.id === pick)!;
  return { pick, fit: chosen.fit, options };
}

// which run goes on which weekday (1 = monday). every run comes straight
// after the morning lift. intervals on monday, legs fresh after a light
// sunday; easy with strides wednesday; the long run has thursday to
// itself; an easy one after the sunday mobility session.
export const PLANNED_RUN: Record<number, SessionId | null> = {
  1: "intervals",
  2: null,
  3: "strides",
  4: "long",
  5: null,
  6: null,
  7: "easy",
};
