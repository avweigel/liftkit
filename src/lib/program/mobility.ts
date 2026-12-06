import type { Step, WarmupItem } from "./warmups";

export type MobilityFlow = WarmupItem & { steps: Step[] };

const sides = (name: string, seconds: number, sub?: string): Step[] => [
  { label: `${name}, left`, seconds, sub },
  { label: `${name}, right`, seconds },
];
const sum = (steps: Step[]) => steps.reduce((t, st) => t + st.seconds, 0);
const flow = (id: string, name: string, detail: string, tags: string, bring: string, steps: Step[]): MobilityFlow => ({
  id,
  name,
  dose: `${Math.round(sum(steps) / 60)} min`,
  detail,
  tags,
  bring,
  seconds: sum(steps),
  steps,
});

// the evening dose, at home on a mat. optional every night. these are the
// passive holds that keep what the sunday session builds: long, quiet,
// nothing for the wrist. a wall or a doorframe stands in for the stall
// bars. nothing here needs more than a mat and a couple of books.
export const FLOWS: MobilityFlow[] = [
  flow(
    "hips-splits",
    "Hips and splits",
    "Hip flexors, then the front split line. The long one, for the nights after a leg day.",
    "hips splits hip flexors hamstrings couch pigeon",
    "Mat, a wall, two books or blocks",
    [
      ...sides("Couch stretch at the wall", 90, "Back shin up the wall, ribs down, glute squeezed. Breathe"),
      ...sides("Half split", 60, "Front leg straight, hips back over the knee, fold"),
      ...sides("Lizard", 60, "Front foot outside the hands, back knee down or up"),
      ...sides("Pigeon", 90, "Square the hips, then fold over the shin"),
      ...sides("Front split", 60, "Hands on the books, hips square, sink only as far as it stays calm"),
      { label: "90/90 breathing", seconds: 60, sub: "On your back, feet on the wall, long exhales" },
    ],
  ),
  flow(
    "pancake-straddle",
    "Pancake and straddle",
    "Adductors and the straddle fold. Middle split line.",
    "straddle pancake adductors middle split frog butterfly",
    "Mat, a wall",
    [
      { label: "Butterfly", seconds: 60, sub: "Soles together, long spine, fold from the hips" },
      { label: "Frog", seconds: 90, sub: "Knees wide, shins parallel, hips back and down. Breathe" },
      ...sides("Straddle side reach", 45, "Chest toward the knee, other arm over the ear"),
      { label: "Pancake", seconds: 90, sub: "Straddle, chest forward, hands walk out. Hips tip, spine stays long" },
      { label: "Legs up the wall straddle", seconds: 90, sub: "On your back, hips at the wall, let the legs fall open. Gravity does it" },
      { label: "Happy baby", seconds: 60 },
      ...sides("Supine twist", 45, "Knees over, shoulders down"),
    ],
  ),
  flow(
    "backbend-twist",
    "Backbend and twist",
    "Thoracic extension, a gentle backbend, then the twisting you don't do enough of.",
    "backbend bridge camel sphinx twist thoracic",
    "Mat",
    [
      { label: "Cat-cow", seconds: 45, sub: "Slow, breathe with it" },
      { label: "Sphinx", seconds: 60, sub: "Forearms down, ribs lifted, glutes soft" },
      { label: "Cobra", seconds: 45, sub: "Palms down only if the wrist is fine today, otherwise stay in sphinx" },
      { label: "Camel", seconds: 45, sub: "Hands on heels or the low back, chin tucked, ribs in" },
      { label: "Bridge, three holds", seconds: 90, sub: "Palm rule: skip if the handstand scored 2 or 3 today. 20 s up, rest, again" },
      ...sides("Thread the needle", 45, "On all fours, arm under, shoulder to the mat"),
      ...sides("Supine twist", 60, "Knees over, arms wide, shoulders down"),
      { label: "Child's pose", seconds: 60 },
    ],
  ),
  flow(
    "shoulders-thoracic",
    "Shoulders and thoracic",
    "Pecs, lats, upper back. The line the nerve runs through, opened gently, nothing on the wrist.",
    "shoulders pecs lats thoracic upper",
    "Mat, a doorframe",
    [
      ...sides("Pec stretch in the doorframe", 45, "Forearm on the frame, elbow at shoulder height, step through. Mild"),
      ...sides("Lat stretch at the doorframe", 45, "Grip the frame high, hips back, chest through"),
      ...sides("Thoracic rotation on all fours", 45, "Hand behind the head, elbow to the ceiling"),
      { label: "Puppy pose", seconds: 60, sub: "Forearms down, chest to the floor" },
      ...sides("Thread the needle", 45),
      ...sides("Overhead tricep stretch", 30, "Elbow by the ear, ribs down"),
      { label: "Child's pose, side reach", seconds: 60, sub: "Walk the hands to one side, then the other" },
    ],
  ),
  flow(
    "short-settle",
    "The short one",
    "Ten minutes. Hips and a twist, for a night with no time.",
    "short quick settle",
    "Mat",
    [
      ...sides("Couch stretch at the wall", 60, "Ribs down, glute squeezed"),
      ...sides("Pigeon", 60),
      { label: "Straddle, chest forward", seconds: 60 },
      ...sides("Supine twist", 45),
      { label: "90/90 breathing", seconds: 60, sub: "Long exhales" },
    ],
  ),
];

// the nights rotate so the three lines (front split, middle split, back
// and twist) each come round twice a week, shoulders on sunday
const BY_WEEKDAY: Record<number, string> = {
  1: "hips-splits",
  2: "pancake-straddle",
  3: "backbend-twist",
  4: "hips-splits",
  5: "pancake-straddle",
  6: "backbend-twist",
  7: "shoulders-thoracic",
};

export function suggestedFlow(weekday: number): MobilityFlow {
  return FLOWS.find((f) => f.id === BY_WEEKDAY[weekday]) ?? FLOWS[0];
}

export function mobilityFlow(id: string): MobilityFlow | undefined {
  return FLOWS.find((f) => f.id === id);
}
