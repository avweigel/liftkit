import type { DayKind } from "./day-profile";

export type WarmupItem = {
  id: string;
  name: string;
  dose?: string;
  detail?: string;
  // shows a countdown when set
  seconds?: number;
  // what to set the machine to, shown big on the timer
  setting?: string;
  cue?: string;
  // a placeholder that asks you to pick a machine before the timer shows
  chooser?: boolean;
  // extra words for search, so "hips" or "cardio" finds the right things
  tags?: string;
  // a guided sequence: the timer names each piece as it comes
  steps?: Step[];
  // what to carry over before starting
  bring?: string;
};

export type Step = { label: string; seconds: number; sub?: string; where?: string; level?: number };

// a few seconds to get into position wherever the next piece happens
// somewhere else. left to right doesn't count, so the list stays honest
// about its length and the timer only pauses when you actually move.
export const TRANSITION_SECONDS = 7;

export function withTransitions(steps: Step[]): Step[] {
  const out: Step[] = [];
  steps.forEach((st, i) => {
    const prev = steps[i - 1];
    if (prev && st.where && prev.where && st.where !== prev.where) {
      out.push({ label: "Get set", sub: `Move to the ${st.where.toLowerCase()}`, seconds: TRANSITION_SECONDS, where: st.where });
    }
    out.push(st);
  });
  return out;
}

export function timerSeconds(steps: Step[]): number {
  return withTransitions(steps).reduce((t, st) => t + st.seconds, 0);
}

export type WarmupSlot = "open";

// the warm-up is one timer: three rounds of sun salutations on the mat,
// then a few minutes of whatever the day needs, done your own way. the
// timer names the focus and counts down, nothing more. the walk in did
// the pulse raising; the ramp sets on the first lift do the rest.
const SUN: Step = { label: "Sun salutations", sub: "Three rounds, slow. Knees down on the chaturanga if the wrist says so", seconds: 180 };

const targeted = (focus: string, sub: string, seconds = 300): Step => ({ label: `${focus[0].toUpperCase()}${focus.slice(1)}, your way`, sub, seconds });

const open = (id: string, name: string, detail: string, tags: string, steps: Step[]): WarmupItem => ({
  id,
  name,
  dose: `${Math.round(steps.reduce((t, st) => t + st.seconds, 0) / 60)} min`,
  detail,
  tags,
  bring: "Mat",
  seconds: steps.reduce((t, st) => t + st.seconds, 0),
  steps,
});

const OPEN: WarmupItem[] = [
  open(
    "open-upper",
    "Upper day",
    "Sun salutations, then shoulders and pecs your own way. Pec opener and shoulder opener on the stall bars are the two I'd keep.",
    "upper shoulders chest pull push",
    [SUN, targeted("shoulders and pecs", "Your call. Pec opener and shoulder opener on the bars, then whatever else feels tight. Ramp sets after")],
  ),
  open(
    "open-hinge",
    "Hinge day",
    "Sun salutations, then hips and hamstrings your own way, then an empty-bar good morning set.",
    "lower hips hamstrings hinge deadlift",
    [SUN, targeted("hips and hamstrings", "Your call. 90/90 switches, glute bridges, Cossacks, then a set of empty-bar good mornings")],
  ),
  open(
    "open-squat",
    "Squat day",
    "Sun salutations, then ankles and hips your own way, then a deep squat hold on the bars.",
    "lower hips ankles squat",
    [SUN, targeted("ankles and hips", "Your call. Cossacks, ankle rocks, a deep squat hold holding the stall bars, then the bar")],
  ),
  open(
    "open-short",
    "Sun salutations only",
    "For the long run day and the mobility day. The session itself is the warm-up.",
    "short quick run mobility sunday thursday",
    [SUN],
  ),
  open(
    "open-long",
    "The long version",
    "Sun salutations, then seven minutes for a day everything feels stuck.",
    "long stiff",
    [SUN, targeted("whatever is stuck", "Your call. Take the time", 420)],
  ),
];

export type WarmupPlan = {
  open: WarmupItem;
};

export function defaultWarmup(kind: DayKind): WarmupPlan {
  const id =
    kind === "hinge"
      ? "open-hinge"
      : kind === "squat"
        ? "open-squat"
        : kind === "mobility" || kind === "core" || kind === "other" || kind === "whole" || kind === "metcon"
          ? "open-short"
          : "open-upper";
  return { open: OPEN.find((o) => o.id === id)! };
}

export function warmupChoices(): WarmupItem[] {
  return OPEN;
}

export function warmupItem(id: string): WarmupItem | undefined {
  return OPEN.find((i) => i.id === id);
}
