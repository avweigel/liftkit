import { z } from "zod";
import { WALK_KMH, type HillKind, type Step } from "./running";

const MAX_INCLINE = 15;

export type BeltStep = { label: string; seconds: number; level?: number; hill?: Step["hill"] };

// an incline change holds for the part it was made in: the hill, or the flat
export type Slope = "up" | "flat";
const inclineIn = (label: string) => Number(label.match(/([\d.]+)%/)?.[1] ?? 0);
export const slopeOf = (st: BeltStep | undefined): Slope => (inclineIn(st?.label ?? "") > 0 ? "up" : "flat");
export const tiltAt = (changes: PaceChange[], t: number, slope: Slope) => {
  let tilt = 0;
  for (const c of changes) if (c.at <= t && c.slope === slope) tilt = c.tilt ?? 0;
  return tilt;
};
// the slope a run step should be at right now
export const inclineOf = (st: BeltStep | undefined, changes: PaceChange[], t: number) =>
  Math.min(MAX_INCLINE, Math.max(0, inclineIn(st?.label ?? "") + tiltAt(changes, t, slopeOf(st))));

// what a speed change carries over to. pushing a sprint says nothing about
// the easy running after it, so each kind keeps its own offset
export type Pace = "hard" | "easy" | "down";
export const paceOf = (st: BeltStep | undefined): Pace => {
  const level = st?.level ?? 4;
  return level >= 8 ? "hard" : level <= 2 ? "down" : "easy";
};

// a treadmill step's speed, when it has one
export const speedOf = (label: string) => {
  const m = label.match(/^([\d.]+)\s*km\/h/);
  return m ? Number(m[1]) : null;
};
// walks stay as walks. anything faster than a brisk walk is a run step
export const isRunStep = (st: BeltStep) => (speedOf(st.label) ?? 0) > 5.5;

// the changes so far applied to every run step they hold for, so the plan
// on screen is the plan you're actually running
export function shifted<T extends BeltStep>(steps: T[], changes: PaceChange[], t: number): T[] {
  return steps.map((st) => {
    const v = speedOf(st.label);
    const offsetKmh = offsetAt(changes, t, paceOf(st));
    if (v == null || !isRunStep(st) || !offsetKmh) return st;
    const next = Math.max(3, Math.round((v + offsetKmh) * 10) / 10);
    return { ...st, label: st.label.replace(/^[\d.]+\s*km\/h/, `${next} km/h`) };
  });
}

// a pace change at a moment in the run. before the first change the
// plan applies, after it the new offset holds until the next change made at
// the same pace.
// walk: dropped to a walk at that moment, until the next change.
// run: cut a planned walk short and started the next run early. it only
// holds for that walk, the run after it is already in the plan.
export type PaceChange = { at: number; kmh: number; pace?: Pace; walk?: boolean; run?: boolean; slope?: Slope; tilt?: number; kind?: HillKind; inc?: number; by?: number };
export const offsetAt = (changes: PaceChange[], t: number, pace: Pace) => {
  let o = 0;
  for (const c of changes) if (c.at <= t && (c.pace ?? pace) === pace) o = c.kmh;
  return o;
};
export const walkingAt = (changes: PaceChange[], t: number) => {
  let w = false;
  for (const c of changes) if (c.at <= t) w = !!c.walk;
  return w;
};

// the pace a change made now belongs to. on a walk that's the run it leads to
export function paceAt(steps: BeltStep[], t: number): Pace {
  let start = 0;
  let i = 0;
  while (i < steps.length - 1 && t >= start + steps[i].seconds) start += steps[i++].seconds;
  return paceOf(steps.slice(i).find(isRunStep) ?? steps[i]);
}

// what the belt should read at a moment: the plan plus everything changed
// on the day. early says a planned walk was cut short
export function beltAt(steps: BeltStep[], t: number, changes: PaceChange[]): { kmh: number | null; walking: boolean; early: boolean; canRun: boolean } {
  let start = 0;
  let i = 0;
  while (i < steps.length - 1 && t >= start + steps[i].seconds) start += steps[i++].seconds;
  const st = steps[i];
  const v = st ? speedOf(st.label) : null;
  if (!st || v == null) return { kmh: null, walking: false, early: false, canRun: false };
  const at = (kmh: number, step: BeltStep) => Math.max(3, Math.round((kmh + offsetAt(changes, t, paceOf(step))) * 100) / 100);
  if (isRunStep(st)) {
    const walking = walkingAt(changes, t);
    return { kmh: walking ? WALK_KMH : at(v, st), walking, early: false, canRun: true };
  }
  const next = steps.slice(i + 1).find(isRunStep);
  const last = changes.filter((c) => c.at <= t).at(-1);
  if (next && last?.run && last.at >= start) return { kmh: at(speedOf(next.label)!, next), walking: false, early: true, canRun: true };
  return { kmh: v, walking: true, early: false, canRun: !!next };
}

// ---------- the hill walk ----------

export const INCLINE_STEP = 0.5;
const MIN_WALK = 2;
const MAX_WALK = 9;

// the slope and speed of a hill walk step at a moment. what's stored is the
// distance from the plan, so the climbs keep their shape when you change one
export function hillAt(st: BeltStep, start: number, t: number, changes: PaceChange[]): { incline: number; kmh: number } {
  const hill = st.hill ?? { kind: "ease", incline: 0, kmh: 0 };
  const last = changes.filter((c) => c.at <= t && c.kind === hill.kind && (hill.kind !== "ease" || c.at >= start)).at(-1);
  return {
    incline: Math.min(MAX_INCLINE, Math.max(0, hill.incline + (last?.inc ?? 0))),
    kmh: Math.round(Math.min(MAX_WALK, Math.max(MIN_WALK, hill.kmh + (last?.by ?? 0))) * 100) / 100,
  };
}

// the plan as it stands right now, changes carried forward, for the screen
export function hillPlan<T extends BeltStep>(steps: T[], t: number, changes: PaceChange[]): T[] {
  const made = changes.filter((c) => c.at <= t);
  let start = 0;
  return steps.map((st) => {
    const from = start;
    start += st.seconds;
    if (!st.hill) return st;
    const now = hillAt(st, from, Math.max(t, from), made);
    return { ...st, label: `${now.incline}%`, hill: { ...st.hill, kmh: now.kmh } };
  });
}

// what the belt really did, in order: the plan with every change made on
// the day, cut where the speed changed
export const speedsSchema = z
  .array(z.object({ s: z.number().int().min(1).max(36000), kmh: z.number().min(0).max(30), incline: z.number().min(0).max(40).optional() }))
  .max(600);
export type SpeedSegment = z.infer<typeof speedsSchema>[number];

export function speedsRun(steps: BeltStep[], elapsedS: number, changes: PaceChange[]): SpeedSegment[] {
  const out: SpeedSegment[] = [];
  let start = 0;
  for (const st of steps) {
    const end = Math.min(start + st.seconds, elapsedS);
    const v = st.hill?.kmh ?? speedOf(st.label);
    if (v != null && end > start) {
      const cuts = [start, ...changes.map((c) => c.at).filter((t) => t > start && t < end).sort((a, b) => a - b), end];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const at = cuts[i];
        const s = cuts[i + 1] - at;
        if (s <= 0) continue;
        const hill = st.hill ? hillAt(st, start, at, changes) : null;
        const incline = hill ? hill.incline : inclineOf(st, changes, at);
        const seg: SpeedSegment = { s, kmh: hill ? hill.kmh : (beltAt(steps, at, changes).kmh ?? v), ...(incline ? { incline } : {}) };
        const last = out.at(-1);
        if (last && last.kmh === seg.kmh && last.incline === seg.incline) last.s += s;
        else out.push(seg);
      }
    }
    start += st.seconds;
  }
  return out;
}

export const kmOf = (speeds: SpeedSegment[]) => Math.round(speeds.reduce((km, x) => km + (x.kmh * x.s) / 3600, 0) * 100) / 100;

// ---------- keeping going ----------

// the run with more of the same on the end: another walk and run for a
// run/walk, more easy running for a straight one. longer than anyone needs,
// it gets cut where the distance comes up
const MORE_S = 4 * 3600;
const isWalkStep = (st: BeltStep) => speedOf(st.label) != null && !isRunStep(st);
export function withMore<T extends BeltStep>(steps: T[]): T[] {
  const at = steps.findLastIndex(isRunStep);
  const run = steps[at];
  if (!run) return steps;
  // only a run/walk goes on as one. the walks between sprints are rests
  const [before, between] = [steps[at - 2], steps[at - 1]];
  const walk = between && isWalkStep(between) && before && isRunStep(before) && before.level === run.level ? between : null;
  const round = walk ? [walk, run] : [{ ...run, seconds: MORE_S }];
  const out = [...steps];
  for (let s = 0; s < MORE_S; s += round.reduce((n, st) => n + st.seconds, 0)) out.push(...round);
  return out;
}

// when the distance comes up, in seconds from the start
export function secondsTo(km: number, steps: BeltStep[], changes: PaceChange[]): number {
  let left = km * 3600;
  let t = 0;
  for (const x of speedsRun(steps, steps.reduce((n, st) => n + st.seconds, 0), changes)) {
    if (x.kmh * x.s >= left) return Math.ceil(t + left / x.kmh);
    left -= x.kmh * x.s;
    t += x.s;
  }
  return t;
}

export function cutAt<T extends BeltStep>(steps: T[], seconds: number): T[] {
  const out: T[] = [];
  let left = seconds;
  for (const st of steps) {
    if (left <= 0) break;
    out.push(st.seconds > left ? { ...st, seconds: left } : st);
    left -= st.seconds;
  }
  return out;
}

// a longer run with the push still at the very end. the push covers more
// ground than easy running, so the easy part gives back what it gains
export function pushAtEnd<T extends BeltStep>(km: number, longer: T[], push: T[], changes: PaceChange[]): T[] {
  const pushS = push.reduce((n, st) => n + st.seconds, 0);
  const from = (start: number) => [...cutAt(longer, start), ...push];
  const first = secondsTo(km, longer, changes) - pushS;
  const extraKm = kmOf(speedsRun(from(first), first + pushS, changes)) - km;
  const easy = speedOf(longer[longer.findLastIndex(isRunStep)]?.label ?? "") ?? 0;
  return from(easy > 0 ? Math.round(first - (extraKm * 3600) / easy) : first);
}

// back to back running, whatever the speeds, is one run. a few seconds on
// the way to the right speed is a finger on the button, not a speed
const SETTLE_S = 10;
export function runsIn(speeds: SpeedSegment[]): Array<{ from: number; to: number; seconds: number; incline: number }> {
  const runs: SpeedSegment[][] = [];
  let open = false;
  for (const x of speeds) {
    if (x.kmh <= 5.5) open = false;
    else {
      if (!open) runs.push([]);
      runs.at(-1)!.push(x);
      open = true;
    }
  }
  return runs.map((r) => {
    const held = r.filter((x) => x.s >= SETTLE_S);
    const real = held.length > 0 ? held : r;
    return { from: real[0].kmh, to: real.at(-1)!.kmh, seconds: r.reduce((n, x) => n + x.s, 0), incline: Math.max(0, ...r.map((x) => x.incline ?? 0)) };
  });
}

// the climbs of a hill walk, one line each, flats left out
export function climbsIn(speeds: SpeedSegment[]): Array<{ from: number; to: number; kmh: number }> {
  const climbs: SpeedSegment[][] = [];
  let open = false;
  for (const x of speeds) {
    if ((x.incline ?? 0) <= 3) open = false;
    else {
      if (!open) climbs.push([]);
      climbs.at(-1)!.push(x);
      open = true;
    }
  }
  return climbs.map((c) => {
    const held = c.filter((x) => x.s >= SETTLE_S);
    const real = held.length > 0 ? held : c;
    const seconds = real.reduce((n, x) => n + x.s, 0);
    return { from: real[0].incline!, to: real.at(-1)!.incline!, kmh: real.reduce((n, x) => n + x.kmh * x.s, 0) / seconds };
  });
}
