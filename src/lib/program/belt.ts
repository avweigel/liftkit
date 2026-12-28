import { z } from "zod";
import { WALK_KMH } from "./running";

export type BeltStep = { label: string; seconds: number };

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
export type PaceChange = { at: number; kmh: number; walk?: boolean };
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
    const v = speedOf(st.label);
    if (v != null && end > start) {
      const incline = Number(st.label.match(/(\d+)%/)?.[1] ?? 0);
      const cuts = [start, ...changes.map((c) => c.at).filter((t) => t > start && t < end).sort((a, b) => a - b), end];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const at = cuts[i];
        const s = cuts[i + 1] - at;
        if (s <= 0) continue;
        const kmh = isRunStep(st) ? (walkingAt(changes, at) ? WALK_KMH : Math.max(3, v + offsetAt(changes, at))) : v;
        const seg: SpeedSegment = { s, kmh: Math.round(kmh * 100) / 100, ...(incline ? { incline } : {}) };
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
