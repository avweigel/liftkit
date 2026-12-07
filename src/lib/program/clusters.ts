// cluster progression for the bodyweight skill lifts (chin-ups now, dips
// and the like later). the prescription is a list of reps per set, like
// "3, 3, 2, 2, 2, 2". the ladder: 6 x 2, then 5 x 4, 4 x 5, 3 x 6, then
// add weight and start again at 6 x 2. inside a shape, sets convert from
// the front to one rep more; when every set has converted, the shape
// changes. you earn the next step by hitting every set clean, and you log
// only clean reps, so a logged rep is a clean one.

export type ClusterShape = { sets: number; reps: number };

export const LADDER: ClusterShape[] = [
  { sets: 6, reps: 2 },
  { sets: 5, reps: 4 },
  { sets: 4, reps: 5 },
  { sets: 3, reps: 6 },
];

// how much to add once 3 x 6 is all 7s
export const STEP_KG = 2.5;
// how many sets convert per earned step
const CONVERT_PER_SESSION = 2;

export function isCluster(notes: string | null | undefined): boolean {
  return /\bcluster\b/i.test(notes ?? "");
}

export function targetsOf(prescribedSets: number, prescribedReps: string): number[] {
  const parts = prescribedReps
    .split(",")
    .map((p) => parseInt(p.trim(), 10))
    .filter((n) => Number.isFinite(n));
  if (parts.length === 0) return Array.from({ length: prescribedSets }, () => 2);
  if (parts.length === 1) return Array.from({ length: prescribedSets }, () => parts[0]);
  return parts;
}

function shapeIndex(targets: number[]): number {
  const base = Math.min(...targets);
  const i = LADDER.findIndex((s) => s.sets === targets.length && (s.reps === base || s.reps + 1 === base));
  return i < 0 ? 0 : i;
}

export type ClusterOutcome =
  | { kind: "hold"; targets: number[]; reason: string }
  | { kind: "advance"; targets: number[]; reason: string }
  | { kind: "reshape"; targets: number[]; reason: string }
  | { kind: "load"; targets: number[]; addKg: number; reason: string };

// what the next session should ask for, given this one's logged reps
// per set (working sets only, in order)
export function nextClusterTargets(targets: number[], logged: number[]): ClusterOutcome {
  const hit = targets.map((t, i) => (logged[i] ?? 0) >= t);
  const missed = hit.filter((h) => !h).length;
  if (logged.length < targets.length || missed > 0) {
    return { kind: "hold", targets, reason: missed > 0 ? `${missed} set${missed === 1 ? "" : "s"} short. Same again next time.` : "Not every set logged. Same again next time." };
  }
  const idx = shapeIndex(targets);
  const shape = LADDER[idx];
  const up = shape.reps + 1;
  const remaining = targets.map((t, i) => (t < up ? i : -1)).filter((i) => i >= 0);
  if (remaining.length > 0) {
    const next = [...targets];
    for (const i of remaining.slice(0, CONVERT_PER_SESSION)) next[i] = up;
    return { kind: "advance", targets: next, reason: `All clean. Next time: ${next.join(", ")}.` };
  }
  if (idx < LADDER.length - 1) {
    const s = LADDER[idx + 1];
    const next = Array.from({ length: s.sets }, () => s.reps);
    return { kind: "reshape", targets: next, reason: `Every set at ${up}. New shape: ${s.sets} x ${s.reps}.` };
  }
  const s = LADDER[0];
  return {
    kind: "load",
    targets: Array.from({ length: s.sets }, () => s.reps),
    addKg: STEP_KG,
    reason: `3 x ${up} done. Add ${STEP_KG} kg and start again at 6 x 2.`,
  };
}

export function describeTargets(targets: number[]): string {
  const base = Math.min(...targets);
  const same = targets.every((t) => t === base);
  return same ? `${targets.length} x ${base}` : targets.join(", ");
}
