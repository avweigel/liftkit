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

// setup: a few seconds to get down or switch before it starts.
// deeper: what to do with the last seconds of a stretch, taken out of its
// own time. push marks that piece once the timer has split it off
export type Step = { label: string; seconds: number; sub?: string; where?: string; level?: number; setup?: string; deeper?: string; push?: boolean };

// a few seconds to get into position wherever the next piece happens
// somewhere else. left to right doesn't count, so the list stays honest
// about its length and the timer only pauses when you actually move.
export const TRANSITION_SECONDS = 7;

const PUSH_SECONDS = 10;
const LONG_PUSH_SECONDS = 15;
const LONG_HOLD_SECONDS = 45;

export function withTransitions(steps: Step[]): Step[] {
  const out: Step[] = [];
  steps.forEach((st, i) => {
    const prev = steps[i - 1];
    const moved = !!prev && !!st.where && !!prev.where && st.where !== prev.where;
    if (moved || st.setup) {
      out.push({ label: "Get set", sub: st.setup ?? `Move to the ${st.where!.toLowerCase()}`, seconds: TRANSITION_SECONDS, where: st.where });
    }
    if (!st.deeper) {
      out.push(st);
      return;
    }
    const last = st.seconds >= LONG_HOLD_SECONDS ? LONG_PUSH_SECONDS : PUSH_SECONDS;
    out.push({ ...st, seconds: st.seconds - last }, { label: "Go deeper", sub: st.deeper, seconds: last, where: st.where, push: true });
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
const one = (label: string, sub: string, seconds: number): Step => ({ label, sub, seconds });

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

// one block of time, no steps inside it: sun salutations, then whatever
// the day needs, your own way
const OPEN: WarmupItem[] = [
  open("open-upper", "Upper day", "Sun salutations, then shoulders and pecs your own way. Pec opener and shoulder opener on the stall bars are the two I'd keep.", "upper shoulders chest pull push", [
    one("Sun salutations, then shoulders and pecs", "Three rounds on the mat, then the stall bars: pec opener, shoulder opener, whatever else is tight. Ramp sets after", 480),
  ]),
  open("open-hinge", "Hinge day", "Sun salutations, then hips and hamstrings your own way, then an empty-bar good morning set.", "lower hips hamstrings hinge deadlift", [
    one("Sun salutations, then hips and hamstrings", "Three rounds on the mat, then 90/90 switches, glute bridges, Cossacks, a set of empty-bar good mornings", 480),
  ]),
  open("open-squat", "Squat day", "Sun salutations, then ankles and hips your own way, then a deep squat hold on the bars.", "lower hips ankles squat", [
    one("Sun salutations, then ankles and hips", "Three rounds on the mat, then Cossacks, ankle rocks, a deep squat hold holding the stall bars, then the bar", 480),
  ]),
  open("open-short", "Sun salutations only", "For the long run day and the mobility day. The session itself is the warm-up.", "short quick run mobility sunday thursday", [
    one("Sun salutations", "Three rounds, slow", 180),
  ]),
  open("open-long", "The long version", "Ten minutes for a day everything feels stuck.", "long stiff", [
    one("Sun salutations, then whatever is stuck", "Take the time", 600),
  ]),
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
