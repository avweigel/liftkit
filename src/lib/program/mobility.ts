import type { Step, WarmupItem } from "./warmups";

export type MobilityFlow = WarmupItem & { steps: Step[] };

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

// the evening dose, at home on a mat, floor only (no wall, no doorframe).
// each flow is a choreography: you go down once and every move starts
// where the last one ended. kneeling to seated to lying, never back up.
// long, quiet holds. nothing for the wrist.
const step = (label: string, seconds: number, sub?: string): Step => ({ label, seconds, sub });

export const FLOWS: MobilityFlow[] = [
  flow(
    "hips-splits",
    "Hips and splits",
    "One side at a time, kneeling to the floor: lunge, half split, lizard, pigeon, split. Then the other side. Then on your back.",
    "hips splits hip flexors hamstrings lunge pigeon",
    "Mat, two books for the split",
    [
      step("Low lunge, left", 60, "Kneel, left foot forward, hands on the front knee. Hips sink, ribs down, glute on the back leg squeezed"),
      step("Half split, left", 60, "Sit back onto the right heel, left leg straightens, fold over it"),
      step("Lizard, left", 60, "Slide forward again, left foot steps out wide, forearms toward the floor"),
      step("Pigeon, left", 90, "Drop the left shin across under you, right leg long behind. Square the hips, then fold"),
      step("Front split, left", 60, "From pigeon, slide the left leg out straight. Hands on the books, hips square, sink only as far as it stays calm"),
      step("Child's pose", 30, "Sit back, breathe. Then swap sides"),
      step("Low lunge, right", 60, "Right foot forward, hands on the knee, hips sink"),
      step("Half split, right", 60, "Sit back onto the left heel, right leg straightens, fold"),
      step("Lizard, right", 60, "Right foot steps out wide, forearms down"),
      step("Pigeon, right", 90, "Right shin across, left leg long behind. Square, then fold"),
      step("Front split, right", 60, "Slide the right leg out straight. Hands on the books"),
      step("Child's pose", 30, "Sit back, breathe, then roll onto your back"),
      step("Happy baby", 45, "On your back, hold the feet, knees wide toward the armpits"),
      step("Knees to chest, rocking", 30, "Hug the knees, rock gently side to side"),
      step("Constructive rest", 60, "Knees bent, feet flat, hands on the ribs. Long exhales, let the back settle"),
    ],
  ),
  flow(
    "pancake-straddle",
    "Pancake and straddle",
    "Seated the whole way: butterfly into the straddle, into the pancake, forward into frog, then onto your back.",
    "straddle pancake adductors middle split frog butterfly",
    "Mat",
    [
      step("Butterfly, sit tall", 60, "Soles together, hands on the ankles, spine long. Let the knees sink"),
      step("Butterfly fold", 45, "Hinge forward from the hips, chest toward the feet"),
      step("Open to straddle, rock", 30, "Legs wide, sit tall, rock the pelvis forward and back a few times"),
      step("Straddle side reach, left", 45, "Chest toward the left knee, right arm over the ear"),
      step("Straddle side reach, right", 45, "Chest toward the right knee, left arm over the ear"),
      step("Pancake", 90, "Hands walk forward on the floor, chest to the floor, hips tipping. Spine stays long"),
      step("Frog", 90, "From the pancake, walk the hands back, bend the knees and roll onto them, knees wide, shins parallel. Hips back and down"),
      step("Child's pose, knees wide", 45, "Hips to the heels, arms long"),
      step("Supine butterfly", 60, "Roll onto your back, soles together, knees fall open, arms out"),
      step("Happy baby", 45, "Hold the feet, knees wide"),
      step("Supine twist, left", 45, "Knees over to the left, shoulders down, look right"),
      step("Supine twist, right", 45, "Knees over to the right"),
      step("Constructive rest", 45, "Knees bent, feet flat, long exhales"),
    ],
  ),
  flow(
    "backbend-twist",
    "Backbend and twist",
    "All fours to your belly to kneeling to your back: thoracic first, then the backbend, then the twisting you don't do enough of.",
    "backbend bridge camel sphinx twist thoracic",
    "Mat",
    [
      step("Cat-cow", 45, "On all fours, slow, breathe with it"),
      step("Puppy pose", 45, "Walk the hands forward, chest sinks toward the floor, hips over the knees"),
      step("Thread the needle, left", 45, "Left arm slides under, left shoulder to the mat"),
      step("Thread the needle, right", 45, "Right arm under"),
      step("Sphinx", 60, "Lower to the belly, forearms down, ribs lifted, glutes soft"),
      step("Cobra", 45, "Palms down only if the wrist is fine today, otherwise stay in sphinx"),
      step("Child's pose", 30, "Press back, breathe"),
      step("Camel", 45, "Up to kneeling, hands on the heels or the low back, chin tucked, ribs in"),
      step("Child's pose", 30, "Sit back, breathe, then roll onto your back"),
      step("Bridge, three holds", 90, "Palm rule: skip if the handstand scored 2 or 3 today. 20 s up, rest, again"),
      step("Knees to chest", 20, "Hug them in, let the back settle after the bridges"),
      step("Supine twist, left", 60, "Knees over to the left, arms wide, shoulders down"),
      step("Supine twist, right", 60, "Knees over to the right"),
      step("Constructive rest", 45, "Knees bent, feet flat, long exhales"),
    ],
  ),
  flow(
    "shoulders-thoracic",
    "Shoulders and thoracic",
    "All fours, then your belly, then your side, then your back. Lats, upper back, pecs, with nothing on the wrist.",
    "shoulders pecs lats thoracic upper",
    "Mat",
    [
      step("Cat-cow", 45, "On all fours, slow"),
      step("Puppy pose", 60, "Hands walk forward, chest to the floor, forearms down if the wrist complains"),
      step("Child's pose, reach left", 45, "Hips to the heels, both hands walk to the left. Right lat"),
      step("Child's pose, reach right", 45, "Both hands walk to the right. Left lat"),
      step("Thread the needle, left", 45, "Back to all fours, left arm under"),
      step("Thread the needle, right", 45, "Right arm under"),
      step("Thoracic rotation, left", 45, "All fours, left hand behind the head, elbow to the ceiling, slow"),
      step("Thoracic rotation, right", 45, "Right hand behind the head"),
      step("Sphinx", 45, "Lower to the belly, forearms down, chest open"),
      step("Open books, left", 45, "Roll onto the left side, knees stacked, top arm opens like a book, eyes follow the hand"),
      step("Open books, right", 45, "Roll to the right side"),
      step("Floor angels", 45, "On your back, arms slide up and down the floor, elbows and wrists down"),
      step("Constructive rest", 45, "Knees bent, feet flat, long exhales"),
    ],
  ),
  flow(
    "short-settle",
    "The short one",
    "Eight minutes, kneeling to your back. For a night with no time.",
    "short quick settle",
    "Mat",
    [
      step("Low lunge, left", 45, "Kneel, left foot forward, hips sink"),
      step("Half split, left", 45, "Sit back, left leg straight, fold"),
      step("Pigeon, left", 60, "Left shin across, square, fold"),
      step("Low lunge, right", 45, "Swap sides"),
      step("Half split, right", 45),
      step("Pigeon, right", 60),
      step("Supine twist, left", 45, "Roll onto your back, knees over left"),
      step("Supine twist, right", 45),
      step("Constructive rest", 45, "Knees bent, feet flat, long exhales"),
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
