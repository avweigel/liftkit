import { z } from "zod";
import { WALK_KMH, type Step } from "./running";

export type BeltStep = { label: string; seconds: number; hill?: Step["hill"] };

// a treadmill step's speed, when it has one
export const speedOf = (label: string) => {
  const m = label.match(/^([\d.]+)\s*km\/h/);
  return m ? Number(m[1]) : null;
};
// walks stay as walks. anything faster than a brisk walk is a run step
export const isRunStep = (st: BeltStep) => (speedOf(st.label) ?? 0) > 5.5;

// the pace change applies to every run step, now and still to come, so
// the plan on screen is the plan you're actually running
export function shifted<T extends BeltStep>(steps: T[], offsetKmh: number): T[] {
  if (!offsetKmh) return steps;
  return steps.map((st) => {
    const v = speedOf(st.label);
    if (v == null || !isRunStep(st)) return st;
    const next = Math.max(3, Math.round((v + offsetKmh) * 10) / 10);
    return { ...st, label: st.label.replace(/^[\d.]+\s*km\/h/, `${next} km/h`) };
  });
}

// a pace change at a moment in the run. before the first change the
// plan applies, after it the new offset holds until the next change.
// walk: dropped to a walk at that moment, until the next change.
// run: cut a planned walk short and started the next run early. it only
// holds for that walk, the run after it is already in the plan.
export type PaceChange = { at: number; kmh: number; walk?: boolean; run?: boolean; inc?: number; climb?: boolean };
export const offsetAt = (changes: PaceChange[], t: number) => {
  let o = 0;
  for (const c of changes) if (c.at <= t) o = c.kmh;
  return o;
};
export const walkingAt = (changes: PaceChange[], t: number) => {
  let w = false;
  for (const c of changes) if (c.at <= t) w = !!c.walk;
  return w;
};

// what the belt should read at a moment: the plan plus everything changed
// on the day. early says a planned walk was cut short
export function beltAt(steps: BeltStep[], t: number, changes: PaceChange[]): { kmh: number | null; walking: boolean; early: boolean; canRun: boolean } {
  let start = 0;
  let i = 0;
  while (i < steps.length - 1 && t >= start + steps[i].seconds) start += steps[i++].seconds;
  const st = steps[i];
  const v = st ? speedOf(st.label) : null;
  if (!st || v == null) return { kmh: null, walking: false, early: false, canRun: false };
  const at = (kmh: number) => Math.max(3, Math.round((kmh + offsetAt(changes, t)) * 100) / 100);
  if (isRunStep(st)) {
    const walking = walkingAt(changes, t);
    return { kmh: walking ? WALK_KMH : at(v), walking, early: false, canRun: true };
  }
  const next = steps.slice(i + 1).find(isRunStep);
  const last = changes.filter((c) => c.at <= t).at(-1);
  if (next && last?.run && last.at >= start) return { kmh: at(speedOf(next.label)!), walking: false, early: true, canRun: true };
  return { kmh: v, walking: true, early: false, canRun: !!next };
}

// ---------- the hill walk ----------

export const INCLINE_STEP = 0.5;
const MAX_INCLINE = 15;
export const isClimb = (st: BeltStep) => (st.hill?.incline ?? 0) > 2;

// a change made on a climb carries to the climbs after it, the way a speed
// change carries to later runs. on the flat it's only for that stretch
function inclineAt(st: BeltStep, start: number, t: number, changes: PaceChange[]): number {
  const planned = st.hill?.incline ?? 0;
  const by = changes.filter((c) => c.at <= t && c.inc != null && (isClimb(st) ? !!c.climb : !c.climb && c.at >= start)).at(-1)?.inc ?? 0;
  return Math.min(MAX_INCLINE, Math.max(0, planned + by));
}

// the plan at the slopes that hold right now, for the screen
export function hillPlan<T extends BeltStep>(steps: T[], t: number, changes: PaceChange[]): T[] {
  let start = 0;
  return steps.map((st) => {
    const from = start;
    start += st.seconds;
    return st.hill ? { ...st, label: `${inclineAt(st, from, Math.max(t, from), changes.filter((c) => c.at <= t))}%` } : st;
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
        const incline = st.hill ? inclineAt(st, start, at, changes) : Number(st.label.match(/([\d.]+)%/)?.[1] ?? 0);
        const seg: SpeedSegment = { s, kmh: st.hill ? v : (beltAt(steps, at, changes).kmh ?? v), ...(incline ? { incline } : {}) };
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
export function climbsIn(speeds: SpeedSegment[]): Array<{ from: number; to: number }> {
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
    return { from: real[0].incline!, to: real.at(-1)!.incline! };
  });
}
