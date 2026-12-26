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

export type Verdict =
  | { kind: "back"; weight: number; weeks: number; aim: number }
  | { kind: "up"; weight: number | null; how: string; aim: number }
  | { kind: "stay"; aim: number; short: number; weight: number }
  | { kind: "fill"; aim: number };

// what this session should do, from the last one's working sets. weights
// in kg: the caller converts, because sets are stored in the base unit
export function verdict(
  name: string,
  equipment: string | null | undefined,
  range: RepRange,
  prescribedSets: number,
  last: Array<{ weight: number | null; reps: number; side?: string | null }>,
  context = "",
  daysSince = 0,
): Verdict | null {
  if (last.length === 0) return null;
  const usual = workingWeight(last);
  if (daysSince > BREAK_DAYS && usual > 0)
    return { kind: "back", weight: snapWeight(weightKind(name, equipment, context), usual * COMEBACK, "kg"), weeks: Math.round(daysSince / 7), aim: range.lo };
  // sided rows log twice per set; judge by the weaker side
  const sides = range.perSide || last.some((s) => s.side);
  const need = sides ? prescribedSets * 2 : prescribedSets;
  if (last.length < need) return { kind: "fill", aim: range.hi };
  const weights = last.map((s) => s.weight ?? 0);
  const w = Math.max(...weights);
  const top = last.every((s) => s.reps >= range.hi);
  if (top) {
    const step = nextLoad(name, equipment, w, context);
    return { kind: "up", weight: step.next, how: step.how, aim: range.lo };
  }
  const short = last.filter((s) => s.reps < range.hi).length;
  return { kind: "stay", aim: range.hi, short, weight: usual };
}

export type HeavyPlan = {
  top: { weight: number; why: "start" | "up" | "stay" | "back" };
  back: { weight: number; why: "start" | "up" | "stay" | "back" };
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
  const hi = parseRange(shape.back)?.hi ?? 0;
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
  return { top, back, buildUp };
}
