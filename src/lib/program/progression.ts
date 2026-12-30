import { DB_SIZES_KG, KB_SIZES_KG, LEG_PRESS_KG, snapWeight, weightKind } from "@/lib/display/weight-steps";

// double progression for every loaded lift: a rep range, every set at the
// top of it with nothing in hand, then the weight goes up one step and
// the reps drop back to the bottom. the step is the smallest real one in
// her gym: the next dumbbell on the rack, 1.25 kg plates a side on a bar
// (2.5 total, 5 on the big lower lifts), 2.5 on a cable stack, one pin
// on a machine.

export type RepRange = { lo: number; hi: number; perSide: boolean };

export function parseRange(prescribed: string): RepRange | null {
  const m = prescribed.trim().match(/^(\d+)\s*-\s*(\d+)(\s*\/\s*(side|leg|arm|way))?\s*$/i);
  if (!m) return null;
  return { lo: Number(m[1]), hi: Number(m[2]), perSide: !!m[3] };
}

const BIG_LOWER = /\b(squat|deadlift|hip thrust|leg press|rdl|good morning)\b/i;

export type LoadStep = { next: number | null; how: string };

// the next load up from the current one, in kg. context is the plan's note
// for the row: "one dumbbell" means the logged weight is that one bell.
export function nextLoad(name: string, equipment: string | null | undefined, currentKg: number, context = ""): LoadStep {
  const kind = weightKind(name, equipment, context);
  if (kind === "db-single" || kind === "db-pair") {
    const per = kind === "db-pair" ? currentKg / 2 : currentKg;
    const up = DB_SIZES_KG.find((w) => w > per + 0.01);
    if (up == null) return { next: null, how: "the heaviest dumbbell on the rack" };
    return kind === "db-pair" ? { next: up * 2, how: `two ${up}s` } : { next: up, how: "the next dumbbell" };
  }
  if (kind === "leg-press") {
    const up = LEG_PRESS_KG.find((w) => w > currentKg + 0.5);
    return up == null ? { next: null, how: "past the bottom of the stack, so add reps" } : { next: up, how: "one pin heavier" };
  }
  if (equipment === "machine") return { next: null, how: "one pin heavier" };
  if (kind === "kettlebell") {
    const up = KB_SIZES_KG.find((w) => w > currentKg + 0.01);
    return up == null ? { next: null, how: "past the heaviest bell, so add reps" } : { next: up, how: "the next bell" };
  }
  if (kind === "barbell" && BIG_LOWER.test(name)) return { next: currentKg + 5, how: "2.5 kg a side" };
  if (kind === "barbell") return { next: currentKg + 2.5, how: "1.25 kg a side" };
  if (equipment === "cable") return { next: currentKg + 2.5, how: "one notch on the stack" };
  return { next: currentKg + 2.5, how: "the smallest step" };
}

// weeks away cost some strength, so the first session back starts lighter
// instead of picking up where the last one stopped
const BREAK_DAYS = 21;
const COMEBACK = 0.85;
// the weight most of the work was done at. a session that ramped up has one
// heavy top set, and that's not the number to repeat for every set
function workingWeight(last: Array<{ weight: number | null }>): number {
  const sorted = last.map((s) => s.weight ?? 0).sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

// how the reps climb at one weight: every set at the bottom of the range,
// then the first set at the top, then every set at the top, then the weight
// goes up and it starts over. one small change a week, so it's never a leap.
const MAX_JUMP = 3;
export function nextReps(last: number[], range: { lo: number; hi: number }, sets: number): number[] {
  const at = (i: number) => last[i] ?? 0;
  const goals = Array.from({ length: sets }, (_, i) => {
    const floor = Math.max(range.lo, Math.min(range.hi, at(i)));
    const allIn = last.length >= sets && last.slice(0, sets).every((r) => r >= range.lo);
    if (!allIn) return floor;
    const topped = last.slice(0, sets).filter((r) => r >= range.hi).length;
    const goal = topped > 0 || i === 0 ? range.hi : floor;
    // a wide range (10 to 15) would ask for five more reps at once
    return Math.min(goal, Math.max(range.lo, at(i) + MAX_JUMP));
  });
  return goals;
}

// today's sets, decided from the last session. weights in kg.
// up: heavier, reps back at the bottom. pin: heavier too, but only the
// machine knows its next pin, so the weight is left open.
// reps: same weight, more reps. again: same as last time. back: lighter
// after weeks away.
export type SetPlan = {
  kind: "up" | "pin" | "reps" | "again" | "back";
  weight: number | null;
  from: number;
  goals: number[];
  weeks: number;
};

export function planSets(
  name: string,
  equipment: string | null | undefined,
  range: RepRange,
  sets: number,
  last: Array<{ weight: number | null; reps: number; side?: string | null }>,
  context = "",
  daysSince = 0,
): SetPlan | null {
  if (last.length === 0) return null;
  // sided rows log twice per set: the weaker side speaks for the round
  const left = last.filter((s) => s.side === "L");
  const right = last.filter((s) => s.side === "R");
  let rounds =
    left.length > 0 && right.length > 0
      ? Array.from({ length: Math.min(left.length, right.length) }, (_, i) => ({
          weight: Math.min(left[i].weight ?? 0, right[i].weight ?? 0),
          reps: Math.min(left[i].reps, right[i].reps),
        }))
      : last.map((s) => ({ weight: s.weight ?? 0, reps: s.reps }));
  const usual = workingWeight(rounds);
  if (usual <= 0) return null;
  const bottom = Array.from({ length: sets }, () => range.lo);
  if (daysSince > BREAK_DAYS)
    return { kind: "back", weight: snapWeight(weightKind(name, equipment, context), usual * COMEBACK, "kg"), from: usual, goals: bottom, weeks: Math.round(daysSince / 7) };

  // a lighter first set was a ramp, not a miss, so it's left out of the
  // verdict. a heavier set done inside the range counts as topped out here
  const enough = rounds.length >= sets;
  while (rounds.length > 1 && rounds[0].weight < usual - 0.1) rounds = rounds.slice(1);
  const reps = rounds.map((r) => (r.weight > usual + 0.1 && r.reps >= range.lo ? Math.max(r.reps, range.hi) : r.weight < usual - 0.1 ? Math.min(r.reps, range.lo) : r.reps));
  if (enough && reps.slice(0, sets).every((r) => r >= range.hi)) {
    if (equipment === "machine" && weightKind(name, equipment, context) !== "leg-press") return { kind: "pin", weight: null, from: usual, goals: bottom, weeks: 0 };
    const { next } = nextLoad(name, equipment, usual, context);
    if (next != null) return { kind: "up", weight: next, from: usual, goals: bottom, weeks: 0 };
    return { kind: "again", weight: usual, from: usual, goals: reps.slice(0, sets), weeks: 0 };
  }
  while (enough && reps.length < sets) reps.unshift(Math.min(range.hi, reps[0]));
  const goals = nextReps(reps, range, sets);
  return { kind: goals.some((g, i) => g > (reps[i] ?? 0)) ? "reps" : "again", weight: usual, from: usual, goals, weeks: 0 };
}

export type HeavyPlan = {
  top: { weight: number; why: "start" | "up" | "stay" | "back" };
  back: { weight: number; why: "start" | "up" | "stay" | "back" };
  // reps for each lighter set today
  goals: number[];
  buildUp: Array<{ weight: number; reps: number }>;
};

// one heavy set, then lighter ones. the two climb on their own: the heavy
// set when it hits its reps, the back-off sets when they all reach the top
// of the range. weights in kg. last is in set order, warm-ups left out.
export function heavyPlan(
  name: string,
  equipment: string | null | undefined,
  shape: { top: number; back: string; backSets: number },
  last: Array<{ weight: number | null; reps: number }>,
  start: { top: number; back: number } | null,
  daysSince = 0,
  context = "",
): HeavyPlan | null {
  const kind = weightKind(name, equipment, context);
  const range = parseRange(shape.back) ?? { lo: 0, hi: 0 };
  const hi = range.hi;
  const [first, ...rest] = last;
  const heaviestBack = Math.max(0, ...rest.map((s) => s.weight ?? 0));
  // a session from before this scheme has no heavier first set, and its
  // straight-set weight says nothing about a heavy triple
  const sameScheme = first?.weight != null && rest.length > 0 && first.weight > heaviestBack + 0.1 && heaviestBack > 0;

  let top: HeavyPlan["top"];
  let back: HeavyPlan["back"];
  if (!sameScheme) {
    if (!start) return null;
    top = { weight: start.top, why: "start" };
    back = { weight: start.back, why: "start" };
  } else {
    const heavy = snapWeight(kind, first.weight!, "kg");
    const light = snapWeight(kind, workingWeight(rest), "kg");
    if (daysSince > BREAK_DAYS) {
      top = { weight: snapWeight(kind, heavy * COMEBACK, "kg"), why: "back" };
      back = { weight: snapWeight(kind, light * COMEBACK, "kg"), why: "back" };
    } else {
      const topUp = first.reps >= shape.top ? nextLoad(name, equipment, heavy, context).next : null;
      const backUp = rest.length >= shape.backSets && rest.every((s) => s.reps >= hi) ? nextLoad(name, equipment, light, context).next : null;
      top = topUp != null ? { weight: topUp, why: "up" } : { weight: heavy, why: "stay" };
      back = backUp != null ? { weight: backUp, why: "up" } : { weight: light, why: "stay" };
    }
  }

  const BAR = 20;
  const buildUp: HeavyPlan["buildUp"] = [];
  for (const [share, reps] of [[0.5, 5], [0.7, 3], [0.86, 1]] as const) {
    const w = Math.max(BAR, snapWeight(kind, top.weight * share, "kg"));
    if (w < top.weight && w > (buildUp.at(-1)?.weight ?? 0)) buildUp.push({ weight: w, reps });
  }
  const goals = back.why === "stay" ? nextReps(rest.map((s) => s.reps), range, shape.backSets) : Array.from({ length: shape.backSets }, () => range.lo);
  return { top, back, goals, buildUp };
}
