import type { DayKind } from "./day-profile";
import { withTransitions, type Step, type WarmupItem } from "./warmups";

export type CooldownStep = Step;

export type CooldownItem = WarmupItem & {
  steps: CooldownStep[];
};

const min = (m: number) => Math.round(m * 60);
const hill = (levels: number[], minutes: number): CooldownStep[] =>
  levels.map((l) => ({ label: `${l}%`, seconds: min(minutes), level: l }));
const sides = (name: string, seconds: number, deeper: string, sub?: string): CooldownStep[] => [
  { label: `${name}, left`, seconds, sub, deeper },
  { label: `${name}, right`, seconds, deeper },
];
// kneeling with a foot up behind you takes a moment to get into
const couch = (seconds: number, sub: string, at = "Back foot on the bottom rung"): CooldownStep[] =>
  sides("Couch stretch", seconds, "Squeeze the glute and bring your hips forward and your chest up", sub).map((st, i) => ({
    ...st,
    setup: i === 0 ? `Kneel down. ${at}` : undefined,
  }));
const PIGEON = "Breathe out and let your chest and hips sink";
const TWIST = "Sit tall, breathe out, turn a little further";
const THREAD = "Reach the arm further through as you breathe out";
const LAT = "Sit your hips further back, ribs down";
// where she ends: folded over straight legs
const pike = (seconds: number): CooldownStep => ({ label: "Seated pike", seconds, sub: "Legs straight, fold from the hips, long exhales", deeper: "Reach past your feet and pull your chest toward your shins" });
const at = (where: string, steps: CooldownStep[]): CooldownStep[] => steps.map((st) => ({ ...st, where }));

// every walk keeps the job of a cooldown: climb to a moderate effort you
// could still talk through, then come down slowly so the last few minutes
// are easy. none of them spike your heart rate at the end. walk briskly,
// about 5 to 5.5 km/h, hands off the rails.
const WALKS: CooldownItem[] = [
  {
    id: "walk-hill",
    name: "Incline walk: the hill",
    detail: "Climb 2% every 2 minutes to 12%, then come back down. Even effort up, a long easy descent.",
    tags: "treadmill cardio pyramid",
    steps: hill([3, 5, 7, 9, 11, 12, 10, 8, 6, 4], 2),
  },
  {
    id: "walk-rolling",
    name: "Incline walk: rolling hills",
    detail: "Short climbs to 9% with flatter recoveries. The peaks are too short to spike you, so effort stays steady and it never gets dull.",
    tags: "treadmill cardio intervals",
    steps: [
      { label: "3%", seconds: min(3), level: 3 },
      ...[1, 2, 3, 4].flatMap(() => [
        { label: "9%", seconds: min(2), level: 9 },
        { label: "5%", seconds: min(1.5), level: 5 },
      ]),
      { label: "4%", seconds: min(3), level: 4 },
    ],
  },
  {
    id: "walk-steady",
    name: "Incline walk: steady steps",
    detail: "Three minute blocks, so few changes. Good with a podcast.",
    tags: "treadmill cardio short",
    steps: hill([4, 6, 8, 6, 3], 3),
  },
  {
    id: "walk-ladder",
    name: "Incline walk: long ladder",
    detail: "Up in 2% steps, five minutes held at 12%, then down. The longest easy aerobic work here, so it can stand in for an evening cardio session.",
    tags: "treadmill cardio long zone 2",
    steps: [
      ...hill([3, 5, 7, 9, 11], 2),
      { label: "12%", seconds: min(5), level: 12 },
      ...hill([10, 8, 6, 4, 2], 2),
    ],
  },
  {
    id: "walk-short",
    name: "Incline walk: short hill",
    detail: "Up to 10% and back. For days with tired legs or no time.",
    tags: "treadmill cardio short quick",
    steps: hill([4, 7, 10, 7, 4], 2),
  },
];

// the stretch at the end of the morning: ten minutes after a lift-only
// day, five after a run, and nothing for the wrist (it flares). stall
// bars first, then the mat in front of them, never back up. the real
// flexibility work lives in the sunday session and the evenings at home.
const STRETCHES: CooldownItem[] = [
  {
    id: "stretch-lower-10",
    name: "Lower body",
    detail: "Stall bars, then the mat. Hamstrings, hip flexors, glutes, adductors.",
    tags: "stretch mobility legs hips hamstrings flexibility",
    bring: "Mat",
    steps: [
      ...at("Stall bars", [
        ...sides("Hamstring on the bars", 45, "Chest toward your shin, toes pulled back", "Heel on a rung, hips square, fold"),
        ...couch(60, "Knee on the mat, ribs down, glute squeezed"),
      ]),
      ...at("Mat", [
        ...sides("Pigeon", 60, PIGEON),
        { label: "Straddle, chest forward", seconds: 60, deeper: "Walk your hands further out, belly toward the floor" },
        ...sides("Seated twist", 30, TWIST),
        pike(45),
      ]),
    ],
  },
  {
    id: "stretch-upper-10",
    name: "Upper body",
    detail: "Stall bars, then the mat. Lats, pecs, thoracic, triceps. Nothing for the wrist.",
    tags: "stretch mobility shoulders chest back flexibility",
    bring: "Mat",
    steps: [
      ...at("Stall bars", [
        ...sides("Lat stretch on the bars", 45, LAT, "Grip high, hips back, chest through"),
        { label: "Pec opener on the bars", seconds: 60, sub: "Face away, hands on a bar above the shoulders, step forward", deeper: "Half a step further forward, ribs down" },
        ...sides("Overhead tricep stretch", 30, "Draw the elbow further back, ribs down", "Standing, elbow by the ear"),
      ]),
      ...at("Mat", [
        ...sides("Thoracic rotation on all fours", 40, "Hold at the top and turn your chest further open"),
        { label: "Puppy pose", seconds: 60, sub: "Forearms down if the wrist complains", deeper: "Melt your chest toward the floor, hips high" },
        ...sides("Thread the needle", 40, THREAD),
        pike(45),
      ]),
    ],
  },
  {
    id: "stretch-run-5",
    name: "After the run",
    detail: "Hamstrings and hip flexors at the bars, then pigeon and a pike on the mat. The short one, because the run ate the time.",
    tags: "stretch mobility run hamstrings hips flexibility short",
    bring: "Mat",
    steps: [
      ...at("Stall bars", [
        ...sides("Hamstring on the bars", 30, "Chest toward your shin, toes pulled back", "Heel on a rung, toes pulled back so the calf gets it too"),
        ...couch(45, "Knee on the mat, ribs down"),
      ]),
      ...at("Mat", [...sides("Pigeon", 45, PIGEON), pike(45)]),
    ],
  },
];

const OTHER: CooldownItem[] = [
  {
    id: "machine-easy",
    name: "Easy bike or elliptical",
    detail: "Spin bike or elliptical at a pace you could chat at.",
    tags: "cardio machine bike elliptical",
    steps: [{ label: "Easy pace", seconds: min(10) }],
  },
  {
    id: "stretch-lower",
    name: "Lower body stretch",
    detail: "Hips, quads and hamstrings. Breathe slowly, ribs down.",
    tags: "stretch mobility legs hips",
    steps: [
      ...sides("Pigeon", 45, PIGEON),
      ...couch(45, "Ribs down, glute squeezed", "Back foot up behind you"),
      { label: "Child's pose, side reach", seconds: 60, deeper: "Walk your hands further over, hips stay back" },
      ...sides("Supine twist", 30, "Breathe out and let the knees get heavier"),
      pike(60),
    ],
  },
  {
    id: "stretch-upper",
    name: "Upper body stretch",
    detail: "Chest, lats and upper back. Use the doorway and a rack.",
    tags: "stretch mobility shoulders chest back",
    steps: [
      ...sides("Doorway chest stretch", 45, "Turn your chest further away from the arm"),
      ...sides("Lat stretch on the rack", 45, LAT),
      ...sides("Thread the needle", 30, THREAD),
      pike(60),
    ],
  },
  {
    id: "stretch-flow",
    name: "Full body flow",
    detail: "Like the warm-up, but slow: long holds and long exhales.",
    tags: "stretch mobility sun salutation yoga",
    steps: [
      { label: "Slow sun salutations", seconds: 90 },
      ...sides("Lizard with reach", 45, "Hips lower, reach higher"),
      ...sides("Pigeon", 30, PIGEON),
      pike(60),
    ],
  },
];

// a moment to get into each new stretch. switching sides is quick, so the
// second side starts right away
const stretchName = (st: CooldownStep) => st.label.replace(/, (left|right)$/, "");
const withSetups = (item: CooldownItem): CooldownItem => ({
  ...item,
  steps: item.steps.map((st, i) => {
    const prev = item.steps[i - 1];
    const same = !prev || stretchName(prev) === stretchName(st) || prev.where !== st.where;
    return same || st.setup || st.level != null ? st : { ...st, setup: `${stretchName(st)} next` };
  }),
});

// the length comes off the clock, so the day's list and the timer can't
// disagree when a stretch changes
const timed = (item: CooldownItem): CooldownItem => ({
  ...item,
  dose: `${Math.round(withTransitions(item.steps).reduce((n, st) => n + st.seconds, 0) / 60)} min`,
});

const ALL = [
  ...STRETCHES.map(withSetups).map(timed).map((item) => ({ ...item, name: `${item.name}, ${item.dose}` })),
  ...[...WALKS, ...OTHER].map(withSetups).map(timed),
];

// always legs, upper body lifts included: she stretches her upper body on
// her own through the day, so that one is only there as a swap. a day with a run gets the
// short one whatever the lift was (the caller decides that, see
// runDayCooldown). the walks stay as swaps.
const PREFERRED: Record<DayKind, string> = {
  squat: "stretch-lower-10",
  hinge: "stretch-lower-10",
  push: "stretch-lower-10",
  pull: "stretch-lower-10",
  arms: "stretch-lower-10",
  whole: "stretch-run-5",
  metcon: "stretch-flow",
  core: "stretch-lower-10",
  mobility: "stretch-run-5",
  other: "stretch-run-5",
};

export const RUN_DAY_COOLDOWN = "stretch-run-5";
// the climbs work calves, glutes and hip flexors, so a hill walk gets the leg
// stretch even after an upper body lift. there's time for the longer one
const WALK_DAY_COOLDOWN = "stretch-lower-10";

// what you did on your feet, or are about to. a run outranks a walk
export type OnFoot = "run" | "walk" | null;
export function onFoot(sessions: Array<string | null | undefined>): OnFoot {
  const went = sessions.filter((s) => s !== undefined && s !== "none");
  return went.some((s) => s !== "walk") ? "run" : went.length > 0 ? "walk" : null;
}

export function cooldownChoices(): CooldownItem[] {
  return ALL;
}

export function cooldownItem(id: string): CooldownItem | undefined {
  return ALL.find((c) => c.id === id);
}

export function preferredCooldown(kind: DayKind, foot: OnFoot = null): CooldownItem {
  return cooldownItem(foot === "run" ? RUN_DAY_COOLDOWN : foot === "walk" ? WALK_DAY_COOLDOWN : PREFERRED[kind]) ?? WALKS[0];
}

export function cooldownSeconds(item: CooldownItem): number {
  return item.steps.reduce((t, s) => t + s.seconds, 0);
}
