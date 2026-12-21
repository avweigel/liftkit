// cluster progression for the bodyweight skill lifts (chin-ups now, dips
// and the like later). one dial: five sets, always. the prescription is
// reps per set, like "3, 3, 2, 2, 2", and the reps climb from 2 to 6 by
// converting sets from the front, two at a time, every session where
// every set was hit clean. 5 x 6 clean means 10 in a row is there, so
// then weight goes on and the reps start again at 2. you log only clean
// reps, so a logged rep is a clean one.

export const CLUSTER_SETS = 5;
export const START_REPS = 2;
export const TOP_REPS = 6;
// how much to add once 5 x 6 is clean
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

export type ClusterOutcome =
  | { kind: "hold"; targets: number[]; reason: string }
  | { kind: "advance"; targets: number[]; reason: string }
  | { kind: "load"; targets: number[]; addKg: number; reason: string };

// what the next session should ask for, given this one's logged reps
// per set (working sets only, in order). an old six-set prescription is
// folded to five: the first five sets carry over.
export function nextClusterTargets(targetsIn: number[], logged: number[]): ClusterOutcome {
  const targets = targetsIn.slice(0, CLUSTER_SETS);
  while (targets.length < CLUSTER_SETS) targets.push(Math.min(...targets, START_REPS));
  const hit = targets.map((t, i) => (logged[i] ?? 0) >= t);
  const missed = hit.filter((h) => !h).length;
  if (logged.length < targets.length || missed > 0) {
    return { kind: "hold", targets, reason: missed > 0 ? `${missed} set${missed === 1 ? "" : "s"} short. Same again next time.` : "Not every set logged. Same again next time." };
  }
  const base = Math.min(...targets);
  const up = base + 1;
  const remaining = targets.map((t, i) => (t < up ? i : -1)).filter((i) => i >= 0);
  if (base >= TOP_REPS && remaining.length === 0) {
    return {
      kind: "load",
      targets: Array.from({ length: CLUSTER_SETS }, () => START_REPS),
      addKg: STEP_KG,
      reason: `5 x ${TOP_REPS} clean. Add ${STEP_KG} kg and start again at 5 x ${START_REPS}.`,
    };
  }
  const next = [...targets];
  for (const i of remaining.slice(0, CONVERT_PER_SESSION)) next[i] = up;
  return { kind: "advance", targets: next, reason: `All clean. Next time: ${next.join(", ")}.` };
}

export function describeTargets(targets: number[]): string {
  const base = Math.min(...targets);
  const same = targets.every((t) => t === base);
  return same ? `${targets.length} x ${base}` : targets.join(", ");
}

// where this prescription sits on the climb from 5 x 2 to 5 x 6: total
// reps now, out of the 30 that earn the weight
export function clusterProgress(targets: number[]): { reps: number; of: number } {
  return { reps: targets.reduce((n, t) => n + t, 0), of: CLUSTER_SETS * TOP_REPS };
}
