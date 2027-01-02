// short how-tos for the exercises in the programs, keyed by slug with any
// left/right suffix removed. "how" is the movement, "cues" are what to
// check mid-set. written for a 5 am gym and for keeping the ribs down.
export type HowTo = { how: string; cues: string[] };

const H: Record<string, HowTo> = {
  // ----- core -----
  "90-90-hip-lift": {
    how: "Lie on your back with your feet on the wall, knees and hips at 90 degrees. Press your heels into the wall and lift your tailbone a few centimetres. Breathe in through your nose, then breathe all the way out until your ribs drop.",
    cues: ["Lower back stays flat on the floor", "Full exhale, pause, then inhale", "Feel the back of your thighs, not your lower back"],
  },
  "wall-slides": {
    how: "Stand with your back, head and arms against the wall, elbows bent like a goalpost. Slide your arms up as far as you can without anything leaving the wall, then pull them back down.",
    cues: ["Ribs stay down, lower back stays near the wall", "Stop where your ribs start to lift", "Slow on the way down"],
  },
  "dead-bug": {
    how: "Lie on your back with your arms pointing at the ceiling and your knees over your hips. Lower one arm and the opposite leg toward the floor, exhale, then bring them back and switch.",
    cues: ["Lower back pressed into the floor the whole time", "Only go as low as you can without arching", "Exhale as you reach"],
  },
  "rotary-torso-machine": {
    how: "Sit tall with the chest pad locked in and your hips pinned to the seat. Turn slowly from the ribs as you breathe out, pause, and come back under control. All reps one way, then switch.",
    cues: ["Hips and legs stay still, only the trunk turns", "Ribs down, no leaning back into the pad", "Slow both directions, no swinging"],
  },
  "front-hold-march": {
    how: "Hold a kettlebell or plate out in front of you at chest height with straight arms. March on the spot, lifting each knee to hip height, slow and steady.",
    cues: ["The weight tries to pull your ribs up: keep them down", "No lean back as the knee comes up", "Long exhale every few steps"],
  },
  "half-kneeling-dumbbell-woodchop": {
    how: "Kneel on one knee with a dumbbell held in both hands up by the shoulder on the side of the up knee. Chop it slowly down and across to the opposite hip, then bring it back.",
    cues: ["Hips stay square to the front", "Ribs down, the chop comes from the trunk", "Exhale on the way down"],
  },
  "half-kneeling-one-arm-overhead-press": {
    how: "Kneel on one knee with a light dumbbell at the shoulder on the same side as the down knee. Press straight up and lower slowly.",
    cues: ["Ribs stay down at the top. If they lift, stop the set", "No side lean", "Glute of the down leg squeezed"],
  },
  "long-lever-hard-plank": {
    how: "Forearm plank with your elbows a hand's width ahead of your shoulders and your feet together. Squeeze your glutes, pull your elbows toward your toes without moving, and breathe out long and slow. Hold for the time.",
    cues: ["Tailbone tucked slightly, no sag in the low back", "Ribs down the whole hold. If they lift, the set is over", "Once 45 s is clean, a plate on your back"],
  },
  "kettlebell-figure-8s": {
    how: "Wide stance, knees bent, chest up. Pass the bell around the outside of one leg, through your legs to the other hand, then around the outside of the other leg. Keep the eight going.",
    cues: ["Hips low and still, the bell moves, you don't", "Ribs down, flat back", "Exhale as the bell passes through"],
  },
  "reverse-lunge-twist": {
    how: "Hold a dumbbell at your chest. Step one foot back into a lunge, then rotate your trunk toward the front leg and back. Step up and switch legs.",
    cues: ["Turn from the ribs, hips stay forward", "Exhale as you rotate", "Front knee stays over the foot"],
  },
  "bear-hold-kettlebell-slide": {
    how: "Hands and toes on the floor, knees an inch up, back flat. A kettlebell sits beside one hand. Reach across with the other hand, slide the bell to the other side, and put the hand back down.",
    cues: ["Hips don't sway or rotate", "Knees stay off the floor", "Exhale as you slide"],
  },
  "slow-leg-lowers": {
    how: "On your back with your legs straight up and your arms by your sides. Lower one leg slowly toward the floor while breathing out, stop just before your lower back lifts, and bring it back. Once that's clean every rep, lower both legs together.",
    cues: ["Lower back stays pressed down", "Belly stays flat, no doming", "Slower on the way down than the way up"],
  },
  "side-plank-reach-through": {
    how: "Side plank on your forearm, top arm reaching to the ceiling. Thread the top arm under your body as you rotate toward the floor, then open back up.",
    cues: ["Hips stay lifted and stacked", "Exhale as you rotate under", "Turn from the ribs, not the hips"],
  },
  "side-plank": {
    how: "Lie on your side on one forearm, elbow under the shoulder. Lift your hips so you're in a straight line from head to feet and hold.",
    cues: ["Hips forward, not piked back", "Bottom ribs pull toward the hip", "Breathe slowly"],
  },
  "copenhagen-with-twist": {
    how: "Side plank with your top leg on a bench and the bottom leg free. Lift your hips, then rotate your top arm under your body and back up. Extend and crunch is one rep.",
    cues: ["Slow and controlled", "Exhale as you rotate", "Inner thigh of the top leg does the work"],
  },
  "pallof-press": {
    how: "Stand side-on to a cable at chest height, handle at your chest. Press it straight out in front of you, hold for a breath, and bring it back without letting it pull you round.",
    cues: ["Hips and shoulders stay square", "Ribs down, glutes on", "The cable should never win"],
  },
  "bear-hold": {
    how: "On hands and knees, tuck your toes and lift your knees an inch off the floor. Hold with a flat back.",
    cues: ["Push the floor away", "Back stays flat, no sagging", "Breathe behind your ribs"],
  },
  "bear-crawl": {
    how: "From a bear hold with knees an inch up, crawl forward with opposite hand and foot together, small steps, then back.",
    cues: ["Knees stay low", "Hips stay level, no rocking", "Slow and quiet"],
  },
  "bird-dog": {
    how: "On hands and knees, reach one arm forward and the opposite leg back until they're level with your body. Hold for 3 seconds, come back down, switch sides.",
    cues: ["Imagine a glass of water on your lower back", "Leg only as high as your hip", "Exhale as you reach"],
  },
  "body-saw": {
    how: "Forearm plank with your feet staying put. Rock back on your toes until your shoulders are behind your elbows, then rock forward until they're past them.",
    cues: ["Body moves as one piece", "Ribs down, glutes on", "Small and slow. Stop before your belly domes"],
  },
  "reverse-crunch": {
    how: "Lie on your back with knees bent over your hips. Curl your pelvis off the floor, bringing your knees toward your chest, then lower slowly.",
    cues: ["Curl, don't swing", "Exhale as you lift", "Lower back comes down one vertebra at a time"],
  },
  "open-book": {
    how: "Lie on your side with your knees bent and stacked, arms straight out in front. Lift the top arm up and over to the floor behind you, follow it with your eyes, breathe out, and come back. All reps on one side, then roll over.",
    cues: ["Knees stay together and down", "The turn comes from the ribs", "Long exhale at the open end"],
  },
  "one-arm-kettlebell-march": {
    how: "Hold one kettlebell at your shoulder with the elbow tucked in. March on the spot, knees to hip height, slow. Switch hands halfway.",
    cues: ["Don't lean away from the bell", "Ribs stacked over hips", "Wrist straight, the bell rests on your forearm"],
  },
  "star-side-plank": {
    how: "Side plank on your forearm. Lift your top leg to hip height and reach the top arm to the ceiling. Hold, then do the other side.",
    cues: ["Hips forward and high", "Top leg straight, toes facing front", "Bring the leg down to finish if your hips drop"],
  },
  "floor-pullover-knees-up": {
    how: "On your back, knees bent over your hips, one dumbbell held above your chest in both hands. Lower it slowly behind your head with nearly straight arms, then bring it back up as you breathe out.",
    cues: ["Low back stays on the floor", "Stop when your ribs start to lift", "Knees stay over your hips"],
  },
  "copenhagen-hold": {
    how: "Side plank on your forearm with your top foot on a bench and the bottom leg free. Lift your hips into a straight line and hold, then do the other side.",
    cues: ["Knee on the bench instead of the foot if your groin is tired", "Hips stacked, not rolled back", "Keep breathing"],
  },
  "lying-knee-wipers": {
    how: "On your back, holding the bottom rung of the stall bars, knees over your hips. Lower both knees slowly to one side, stop before your shoulder lifts, bring them back, then the other side.",
    cues: ["Both shoulders stay down", "Exhale as the knees come back up", "Ribs down, smaller range if your back arches"],
  },
  "kettlebell-windmill": {
    how: "Bell locked out overhead in one hand, feet wide and turned away from it. Push your hips toward the bell side and slide the free hand down the other leg, eyes on the bell, then stand back up.",
    cues: ["Hips go sideways, then the chest turns open", "The arm stays straight up the whole time", "Only as low as your ribs stay down"],
  },
  "hanging-tuck-and-kick": {
    how: "Hang from the bar with your shoulders pulled down. Lift your knees to your chest, straighten your legs out in front, then lower them slowly.",
    cues: ["No swing", "Exhale as the knees come up", "Bend the knees again if your belly domes"],
  },
  "cable-crunch": {
    how: "Kneel facing a high cable with the rope by your head. Crunch your ribs toward your hips, rounding your back, then come up slowly.",
    cues: ["Hips stay still, the spine bends", "Exhale hard at the bottom", "Watch for doming down the middle"],
  },
  "ab-wheel-rollout": {
    how: "Kneel with your hands on the wheel under your shoulders. Roll forward slowly as far as you can keep a flat back, then pull back to the start.",
    cues: ["Stop before your back arches", "Ribs down, glutes squeezed", "Short range is fine"],
  },
  "suitcase-carry": {
    how: "Hold one heavy dumbbell at your side and walk tall. Switch hands for the way back.",
    cues: ["Don't lean toward the weight", "Ribs stacked over hips", "Slow, even steps"],
  },
  "half-kneeling-cable-chop": {
    how: "Kneel on one knee side-on to a high cable. Pull the handle down and across your body to the opposite hip, then let it back up with control.",
    cues: ["Hips stay square", "Turn through the upper back", "Ribs down"],
  },
  "half-kneeling-cable-lift": {
    how: "Kneel side-on to a low cable. Pull the handle up and across your body to above the opposite shoulder, then lower with control.",
    cues: ["Stop before you lean back", "Hips stay square", "Exhale on the lift"],
  },
  crunch: {
    how: "Lie on your back, knees bent. Curl your head and shoulders up by pulling your ribs toward your hips, then lower.",
    cues: ["Exhale as you curl", "Chin tucked", "Small range"],
  },
  // ----- legs -----
  "back-squat": {
    how: "Bar on your upper back, feet about shoulder width. Brace, sit down between your heels, then drive up.",
    cues: ["Big breath and brace before each rep", "Knees track over toes", "Chest and hips rise together"],
  },
  "front-squat": {
    how: "Bar resting on the front of your shoulders, elbows high. Squat down upright, then drive up.",
    cues: ["Elbows up the whole time", "Stay tall", "Brace before each rep"],
  },
  "goblet-squat": {
    how: "Hold one dumbbell at your chest. Squat down between your knees and stand back up.",
    cues: ["Elbows inside the knees at the bottom", "Chest tall", "Whole foot on the floor"],
  },
  deadlift: {
    how: "Bar over mid-foot. Hinge down, grip just outside your legs, brace, and push the floor away until you're standing tall.",
    cues: ["Bar stays against your legs", "Back flat, chest proud", "Finish with glutes, don't lean back"],
  },
  "romanian-deadlift": {
    how: "Stand with the bar at your hips. Push your hips back with soft knees and slide the bar down your thighs until you feel your hamstrings, then stand.",
    cues: ["Hips back, not down", "Bar close to your legs", "Back flat"],
  },
  "dumbbell-rdl": {
    how: "Hold dumbbells in front of your thighs. Push your hips back with soft knees until you feel your hamstrings, then stand up.",
    cues: ["Hips back, not down", "Dumbbells close to your legs", "Back flat"],
  },
  "split-squat": {
    how: "One foot forward, one back, in a long stance. Lower your back knee toward the floor, then push up through the front foot. All reps on one side, then switch.",
    cues: ["Front knee over the foot", "Torso tall", "Back knee lightly kisses the floor"],
  },
  "bulgarian-split-squat": {
    how: "Back foot on a bench, front foot forward. Lower straight down until the front thigh is level, then push back up.",
    cues: ["Most of the weight on the front leg", "Torso slightly forward", "Control the bottom"],
  },
  "leg-press": {
    how: "Feet shoulder width on the platform. Lower until your knees are around 90 degrees, then press back up without locking out.",
    cues: ["Lower back stays on the pad", "Knees track over toes", "Don't lock the knees"],
  },
  "leg-extension": {
    how: "Sit with the pad on your shins. Straighten your legs, squeeze at the top, then lower slowly.",
    cues: ["Pause at the top", "Slow on the way down", "Hold the handles"],
  },
  "leg-curl": {
    how: "Pad just above your heels. Curl your heels toward your glutes, then lower slowly.",
    cues: ["Hips stay down", "Slow on the way down", "Full range"],
  },
  "hip-abduction-machine": {
    how: "Sit with the pads outside your knees. Push your knees apart, pause, then bring them back slowly.",
    cues: ["Sit tall or lean slightly forward", "Pause at the widest point", "Don't let the weights slam"],
  },
  "hip-adduction-machine": {
    how: "Sit with the pads inside your knees. Squeeze your knees together, pause, then open slowly.",
    cues: ["Slow on the way out", "Sit tall", "Pause when they meet"],
  },
  "back-extension": {
    how: "Hips on the pad, feet locked in. Lower your chest toward the floor, then lift until your body is straight. Not further.",
    cues: ["Squeeze glutes to come up", "Stop at straight, don't overarch", "Ribs down at the top"],
  },
  "single-leg-glute-machine": {
    how: "Set up on the machine with one foot on the plate. Press it back and up with your glute, then return slowly. All reps on one side, then switch.",
    cues: ["Hips stay square", "Don't arch your lower back", "Pause at the top"],
  },
  "smith-machine-hip-thrust": {
    how: "Upper back on a bench, bar across your hips with a pad. Drive your hips up until your body is flat, squeeze, then lower.",
    cues: ["Chin tucked, ribs down", "Shins vertical at the top", "Pause and squeeze"],
  },
  "hip-thrust": {
    how: "Upper back on a bench, bar across your hips. Drive your hips up until your body is flat, squeeze, then lower.",
    cues: ["Chin tucked, ribs down", "Shins vertical at the top", "Pause and squeeze"],
  },
  "single-leg-hip-thrust": {
    how: "Upper back on a bench, one foot flat on the floor, the other knee bent up toward you. Push through the heel until your hips are level, hold 2 seconds, lower slowly.",
    cues: ["Hips stay level, no tipping", "Ribs down, chin tucked", "Feel it in the glute. If your hamstring cramps, bring the foot closer"],
  },
  "glute-bridges": {
    how: "Lie on your back, knees bent, feet flat. Push through your heels to lift your hips until your body is straight, squeeze, lower.",
    cues: ["Ribs down, no arching", "Squeeze for 2 seconds", "Push through your heels"],
  },
  "frog-pumps": {
    how: "Lie on your back with the soles of your feet together and knees out. Pump your hips up with a glute squeeze, then lower.",
    cues: ["Small and quick", "Squeeze at the top", "Ribs down"],
  },
  "cable-pull-through": {
    how: "Face away from a low cable with the rope between your legs. Hinge back, then drive your hips forward to stand tall.",
    cues: ["Hips back, not down", "Finish with glutes", "Arms just hold on"],
  },
  "cable-glute-kickback": {
    how: "Ankle strap on, facing the cable. Kick the leg straight back with a slight bend, squeeze, return slowly.",
    cues: ["Don't arch your lower back", "Hips square", "Pause at the back"],
  },
  "standing-cable-hip-abduction": {
    how: "Ankle strap on the outside leg, side-on to a low cable. Lift the leg out to the side, then lower slowly.",
    cues: ["Stay tall, no leaning", "Toes forward", "Slow return"],
  },
  "walking-lunges": {
    how: "Step forward into a lunge, back knee toward the floor, then step through into the next one.",
    cues: ["Torso tall", "Front knee over the foot", "Push through the front heel"],
  },
  "calf-press-on-leg-press": {
    how: "Balls of your feet on the bottom edge of the leg press plate, legs straight. Press with your toes, then lower your heels slowly.",
    cues: ["Full stretch at the bottom", "Pause at the top", "Knees soft, not locked"],
  },
  "standing-calf-raise": {
    how: "Balls of your feet on the step. Rise as high as you can, pause, then lower your heels below the step.",
    cues: ["Full range", "Pause at the top", "Slow on the way down"],
  },
  "tibialis-raise": {
    how: "Lean your back on a wall with your heels a step out. Lift your toes as high as you can, then lower.",
    cues: ["Legs straight", "Full range", "Slow and controlled"],
  },
  "cossack-squat": {
    how: "Wide stance. Shift into one hip and squat down on that leg while the other leg stays straight, toes up. Push back to the middle and switch.",
    cues: ["Heel of the bent leg stays down", "Chest tall", "Only as low as you control"],
  },
  "wide-squat-pulses": {
    how: "Wide stance, toes turned out. Lower to a deep squat and pulse a few centimetres up and down.",
    cues: ["Knees track over toes", "Stay low", "Tall chest"],
  },
  "side-lying-leg-raise": {
    how: "Lie on your side, legs straight. Lift the top leg, then lower with control.",
    cues: ["Toes forward, not up", "Hips stacked", "Slow"],
  },
  "dumbbell-swing": {
    how: "Hold one dumbbell with both hands. Hinge to swing it between your legs, then snap your hips forward to float it to chest height.",
    cues: ["It's a hinge, not a squat", "Arms just guide", "Stand tall at the top"],
  },
  // ----- upper -----
  "bench-press": {
    how: "Lie on the bench with eyes under the bar. Lower the bar to your lower chest, then press it back up.",
    cues: ["Shoulder blades pulled together", "Feet planted", "Bar path slightly back on the way up"],
  },
  "dumbbell-bench-press": {
    how: "Lie on the bench with a dumbbell in each hand at chest level. Press them up over your chest, then lower slowly.",
    cues: ["Shoulder blades back and down", "Elbows about 45 degrees from your body", "Control the bottom"],
  },
  "smith-machine-incline-press": {
    how: "Bench at about 30 degrees under the Smith bar. Lower it to your upper chest, press back up.",
    cues: ["Shoulder blades back", "Elbows slightly tucked", "Ribs down"],
  },
  "overhead-press": {
    how: "Bar at your collarbones. Press it straight up, moving your head back and then through, until it's overhead.",
    cues: ["Squeeze glutes so you don't lean back", "Ribs down", "Finish with the bar over your mid-foot"],
  },
  "dumbbell-shoulder-press": {
    how: "Dumbbells at shoulder height, palms forward. Press up until your arms are straight, then lower.",
    cues: ["Ribs down, no arching", "Glutes on", "Control the way down"],
  },
  "dumbbell-lateral-raise": {
    how: "Dumbbells at your sides. Raise them out to the side to shoulder height, then lower slowly.",
    cues: ["Lead with the elbows", "Slight bend in the elbows", "No swinging"],
  },
  "chin-up": {
    how: "Hang with palms facing you. Pull your chest toward the bar, then lower all the way down.",
    cues: ["Start by pulling shoulders down", "Ribs down, no swinging", "Full hang at the bottom"],
  },
  "dumbbell-row": {
    how: "One hand and knee on a bench, dumbbell in the other hand. Row it to your hip, then lower. All reps on one side, then switch.",
    cues: ["Pull toward your hip, not your chest", "Back flat", "Don't twist"],
  },
  "chest-supported-dumbbell-row": {
    how: "Lie face down on an incline bench with a dumbbell in each hand. Row them up to your sides, squeeze, lower.",
    cues: ["Chest stays on the pad", "Squeeze shoulder blades", "Slow on the way down"],
  },
  "single-arm-cable-row": {
    how: "Sit or stand facing the cable. Row the handle to your side, then let your arm reach forward again.",
    cues: ["Don't twist", "Shoulder down", "Elbow close"],
  },
  "face-pull": {
    how: "Rope at upper chest height. Pull it toward your face, hands ending beside your ears.",
    cues: ["Elbows high", "Squeeze shoulder blades", "Slow return"],
  },
  "single-arm-cable-rear-delt-fly": {
    how: "Cable at shoulder height, pulling across your body with the opposite hand. Sweep the arm out to the side with a slight bend.",
    cues: ["Lead with the elbow", "Don't twist", "Light weight"],
  },
  "push-up": {
    how: "Hands under your shoulders, body straight. Lower your chest to the floor, then push back up.",
    cues: ["Body moves as one piece", "Elbows about 45 degrees", "Ribs down, glutes on"],
  },
  "hammer-curl": {
    how: "Dumbbells at your sides, palms facing each other. Curl them up, then lower slowly.",
    cues: ["Elbows stay at your sides", "No swinging", "Slow on the way down"],
  },
  "incline-dumbbell-curl": {
    how: "Sit back on an incline bench with your arms hanging. Curl the dumbbells up, then lower all the way.",
    cues: ["Elbows stay back", "Full stretch at the bottom", "Slow"],
  },
  "cable-bicep-curl": {
    how: "Face a low cable. Curl the handle up, then lower slowly.",
    cues: ["Elbows at your sides", "Squeeze at the top", "No leaning back"],
  },
  "high-cable-curl": {
    how: "Stand between two high cables, arms out. Curl the handles toward your head.",
    cues: ["Upper arms stay still", "Squeeze at the top", "Slow return"],
  },
  "preacher-curl": {
    how: "Upper arm flat on the preacher pad. Curl the dumbbell up, then lower until your arm is almost straight. All reps on one side, then switch.",
    cues: ["Don't lift off the pad", "Slow on the way down", "Don't fully lock out"],
  },
  "cable-tricep-pushdown": {
    how: "Face a high cable. Push the bar down until your arms are straight, then let it come back up to your chest.",
    cues: ["Elbows pinned at your sides", "Squeeze at the bottom", "Slow return"],
  },
  "tricep-rope-pushdown": {
    how: "Face a high cable with the rope. Push down and spread the rope at the bottom.",
    cues: ["Elbows pinned at your sides", "Spread the rope at the bottom", "Slow return"],
  },
  "overhead-tricep-extension": {
    how: "Hold one dumbbell overhead with both hands. Lower it behind your head, then press back up.",
    cues: ["Elbows point forward", "Ribs down, no arching", "Full stretch"],
  },
  "overhead-cable-tricep-extension": {
    how: "Face away from the cable with the rope overhead. Extend your arms forward and up, then return.",
    cues: ["Elbows stay high", "Ribs down", "Slow return"],
  },
  thruster: {
    how: "Bar in the front rack. Squat down, then drive up and use that to press the bar overhead in one motion.",
    cues: ["Elbows high in the squat", "Drive with the legs", "Ribs down overhead"],
  },
  // ----- the rebuilt week -----
  "chin-up-negative": {
    how: "Jump or step to the top of a chin-up, chin over the bar. Lower yourself as slowly as you can, about 5 seconds, all the way to straight arms.",
    cues: ["Shoulder blades down before you lower", "Fight the whole way", "Step off, never drop into a dead hang"],
  },
  "dumbbell-pullover": {
    how: "Lie on a bench holding one dumbbell over your chest with both hands. Keeping a slight elbow bend, lower it in an arc behind your head until you feel the stretch in your lats, then pull it back.",
    cues: ["Ribs pinned down the whole way", "Slow into the stretch", "Arms stay long"],
  },
  "z-press": {
    how: "Sit on the floor, legs straight out in front, dumbbells at the shoulders. Press straight up without leaning back.",
    cues: ["Sit tall, ribs down", "If you lean back, lighten it", "Lock out over the ears"],
  },
  "trap-3-raise": {
    how: "Chest on an incline bench or bent over, light dumbbells hanging. Raise the arms up and out into a Y, thumbs up, from the lower traps rather than the arms.",
    cues: ["Very light", "Shoulder blades down, not shrugged", "Hold a beat at the top"],
  },
  "landmine-press-standing": {
    how: "Bar in the landmine, the end at your shoulder in one hand, staggered stance. Press it up and away along its arc, then bring it back to the shoulder.",
    cues: ["Ribs down, no lean back", "Glute of the back leg tight", "Press away, not just up"],
  },
  "jefferson-curl": {
    how: "Stand on a step holding a light dumbbell. Tuck the chin and roll down one segment of the spine at a time until you hang, then roll back up the same way.",
    cues: ["Light, it's about range", "Slow, segment by segment", "Knees nearly straight"],
  },
  "single-leg-rdl": {
    how: "Stand on one leg, dumbbell in the opposite hand. Hinge at the hip, the free leg reaching back, until the torso is near parallel, then drive the standing heel down to come up.",
    cues: ["Hips square, not opening", "Soft knee, flat back", "Balance is the work"],
  },
  "half-kneeling-cable-external-rotation": {
    how: "Cable at elbow height, light. Kneel side-on, outside knee up. Elbow pinned to your ribs at 90 degrees, hold the handle across your stomach, rotate the forearm out like a gate, pause, come back slow.",
    cues: ["Elbow never leaves the ribs", "Wrist straight", "Slow back"],
  },
  "kb-halo": {
    how: "Hold a kettlebell upside down by the horns at your chest. Circle it slowly around your head, close to the skull, then the other way.",
    cues: ["Ribs down the whole circle", "Elbows tight, bell close", "Slow and even"],
  },
  "machine-row": {
    how: "Chest on the pad, grab the handles, pull the elbows back past the ribs, squeeze, let it out slow.",
    cues: ["Chest stays on the pad", "Elbows back, not up", "Full stretch at the front"],
  },
  "chest-press-machine": {
    how: "Seat set so the handles sit at mid chest. Press out until the arms are nearly straight, return slow.",
    cues: ["Shoulder blades back on the pad", "Ribs down, no arch", "Slow return"],
  },
  "straight-arm-pulldown": {
    how: "Face a high cable with a bar, arms almost straight. Sweep the bar down to your thighs in an arc, then let it rise.",
    cues: ["Soft elbows, same bend throughout", "Lats, not arms", "Ribs down at the bottom"],
  },
  "prone-dumbbell-hamstring-curl": {
    how: "Face down on a flat bench, a dumbbell held between your feet. Curl the heels toward your glutes, lower slow.",
    cues: ["Hips stay on the bench", "Squeeze at the top", "Light is plenty"],
  },
  "seated-knee-tucks": {
    how: "Sit on the end of a bench, hands gripping the edge behind you, lean back slightly. Pull the knees to the chest, then extend the legs out straight without touching down.",
    cues: ["Ribs down, no doming", "Slow out, controlled in", "Shorten the extension if the back arches"],
  },
  "tuck-front-lever": {
    how: "Hang from the bar, pull the shoulder blades down and back, bring the knees to the chest and lift the hips until your back is flat to the floor. Hold.",
    cues: ["Straight arms", "Shoulder blades down", "Back flat, hips up"],
  },
  "tuck-dragon-flag-negative": {
    how: "Lie under the stall bars holding the bottom rung. Roll up onto the shoulders with the knees tucked, then lower the body as one piece, slowly, until just above the floor.",
    cues: ["5 seconds down", "Hips never sag before the shoulders", "Tuck keeps it from doming"],
  },
  "side-plank-hip-dips": {
    how: "Forearm side plank, feet stacked. Lower the hip toward the floor and lift it back up, slowly.",
    cues: ["Elbow under the shoulder", "Ribs down, no twisting", "Full range both ways"],
  },
  "hanging-knee-raise": {
    how: "Hang from the bar, shoulder blades down. Pull the knees to the chest on an exhale, lower slowly.",
    cues: ["No swing", "Exhale as the knees come up", "Slow down"],
  },
  "hanging-knee-raise-with-twist": {
    how: "Hang from the bar. Pull the knees up toward one elbow, lower, then toward the other.",
    cues: ["Twist from the ribs, not the swing", "Shoulder blades down", "Slow lower"],
  },
  "russian-twist": {
    how: "Sit with feet on the floor, lean back only until the abs engage with the ribs still down, plate at the chest. Rotate slowly to each side.",
    cues: ["Feet down, this isn't a hollow hold", "If it domes, sit up more", "Slow, exhale as you turn"],
  },
  "step-up": {
    how: "Box or bench at knee height, one dumbbell. Step up through the whole foot, stand tall at the top, lower under control.",
    cues: ["Drive through the box leg, don't push off the floor", "Tall at the top", "All reps one side, then switch"],
  },
  "kettlebell-swing": {
    how: "Hinge at the hips, hike the bell back between the legs, snap the hips forward and let the bell float to chest height. Let it swing back and repeat.",
    cues: ["Hips, not arms", "Squeeze the glutes at the top", "Flat back, ribs down"],
  },
  "angled-leg-press-45": {
    how: "Feet shoulder width on the plate, lower the sled until the knees are deep, press back up without locking out.",
    cues: ["Log the plates, not the sled", "Low back stays on the pad", "Heavier than it looks"],
  },
  "seated-leg-press": {
    how: "Feet shoulder width on the plate, press until the legs are nearly straight, return until the knees are deep.",
    cues: ["Low back on the pad", "Don't lock out", "Full range"],
  },
  "hanging-leg-raise": {
    how: "Hang from the bar, shoulder blades down. Raise straight legs toward the bar on an exhale, lower in 3 seconds.",
    cues: ["Bend the knees as much as the midline needs", "No swing", "Slow down"],
  },
  "90-90-press-and-lift": {
    how: "Sit in 90/90, fold over the front shin. Press the shin into the floor for 10 seconds, then lift the front leg an inch off the floor for 5, twice. Then lift the back leg up and down a few times.",
    cues: ["Follow the clock", "Breathe through the presses", "Lift without leaning"],
  },
  "seated-pike-leg-lifts": {
    how: "Sit in a pike, legs straight, hands beside the hips. Lift both heels off the floor and hold a beat, lower.",
    cues: ["Knees locked", "Chest tall", "Small lift counts"],
  },
  "pancake-lift-offs": {
    how: "Fold forward in a wide straddle. Take the hands off the floor and hold the chest forward for 5 seconds, relax, repeat.",
    cues: ["Hips tilting forward", "Legs active", "Breathe"],
  },
  "couch-stretch-active": {
    how: "Kneel facing away from the bench, back foot up on it, front foot forward. Ribs down, glute squeezed. Hold, then drive the back foot into the bench, then squeeze the glute to sink deeper, then lift the back foot off the bench a few times.",
    cues: ["Ribs down, don't arch to find it", "Glute of the back leg squeezed", "Follow the clock"],
  },
  "front-split-heel-elevated": {
    how: "Front heel on a plate, back knee down, hips square. Settle into the split, press both legs into the floor, lift the front leg briefly, then stand up out of it without hands if it's there.",
    cues: ["Hips square", "Top of the back foot on the floor", "Raise the plate over weeks"],
  },
  "thoracic-extension-roller": {
    how: "Roller under the mid back, hands behind the head or arms overhead, ribs held down. Extend over the roller, then move it up a few centimeters and repeat.",
    cues: ["Bend comes from the upper back", "Ribs down, low back long", "Slow"],
  },
  bridge: {
    how: "On your back, hands by the ears, feet near the hips. Press up into a full bridge. Push the floor away through the shoulders and straighten the legs to shift the arch up the spine.",
    cues: ["Shoulders over the hands", "Ribs in, low back long", "Palm rule applies"],
  },
  "bridge-push-up": {
    how: "In the bridge, bend the arms to lower the head toward the floor, then press back up.",
    cues: ["Shoulders stay open", "Small range is fine", "Elbows track forward"],
  },
  "bridge-rocks": {
    how: "In the bridge, rock the weight forward over the hands and back toward the feet.",
    cues: ["Shoulders open as you rock forward", "Slow", "Ribs in"],
  },
  "drop-back": {
    how: "From standing, reach back and lower into a bridge under control, hands landing soft. Stand back up only if it's there without a hand.",
    cues: ["Hips forward first", "Near the wall", "Palm rule applies"],
  },
  "pancake-fold": {
    how: "Sit in a wide straddle, tilt the hips forward and fold the chest toward the floor.",
    cues: ["Hips tilt, back stays long", "Breathe", "Relax into it"],
  },
  camel: {
    how: "Kneel, hands on the heels, push the hips forward and open the chest. Chin tucked.",
    cues: ["Ribs in", "Hips over the knees", "Bend from the upper back"],
  },
  "supine-twist": {
    how: "On your back, knees over to one side, arms wide, shoulders staying down.",
    cues: ["Both shoulders down", "Long exhales", "Let gravity do it"],
  },
  "arnold-press": {
    how: "Seated, dumbbells at the shoulders with palms facing you. Rotate the palms out as you press overhead, reverse on the way down.",
    cues: ["Ribs down at the top", "Smooth rotation", "Full lockout"],
  },
  "seated-cable-row": {
    how: "Sit tall at the low cable, neutral handle. Pull to the belly, elbows past the ribs, let it out slow.",
    cues: ["Chest tall", "Elbows to the hips", "Full stretch forward"],
  },
  "lat-pulldown": {
    how: "Grip just outside the shoulders, lean back slightly, pull the bar to the top of the chest, let it rise slow.",
    cues: ["Elbows down and back", "Chest up", "No swinging"],
  },
  "dumbbell-rear-delt-fly": {
    how: "Bent over or chest on an incline bench, light dumbbells hanging. Raise the arms out to the sides, pinkies up, pause.",
    cues: ["Light", "Pinkies up", "Pause at the top"],
  },
  "cable-fly": {
    how: "Cables at chest height, step forward, slight elbow bend. Bring the hands together in front of the chest, open slowly to the stretch.",
    cues: ["Slow on the way out", "Same elbow bend throughout", "Squeeze in the middle"],
  },
  "skull-crusher": {
    how: "Lying on the bench with the EZ bar over the chest. Bend the elbows to lower it to the forehead, press back up.",
    cues: ["Elbows still", "Slow down", "Full extension"],
  },
  "barbell-row": {
    how: "Hinge over the bar, flat back, torso near parallel. Pull the bar to the belly, lower under control.",
    cues: ["Flat back", "Elbows to the hips", "No heaving"],
  },
  "incline-dumbbell-press": {
    how: "Bench at 30 degrees, dumbbells at the chest. Press up and slightly back, lower to a stretch.",
    cues: ["Shoulder blades pinned", "Ribs down", "Full range"],
  },
  "ez-bar-curl": {
    how: "Stand tall, EZ bar at the thighs. Curl to the shoulders, lower slow.",
    cues: ["Elbows at the sides", "No swing", "Slow down"],
  },
  "tricep-kickback": {
    how: "Hinge over, elbows high and still. Extend the arms back until straight, return slow.",
    cues: ["Elbows stay up", "Squeeze at the top", "Light"],
  },
  "pigeon-stretch": {
    how: "Front shin across the mat, back leg long behind you. Fold over the front leg.",
    cues: ["Hips square", "Long exhales", "Relax the glute"],
  },
  // ----- cardio -----
  "incline-walk": {
    how: "Treadmill at a brisk walk on an incline. Follow the timer for each incline change.",
    cues: ["Hands off the rails", "Ribs stacked over hips", "Breathe through your nose if you can"],
  },
  "assault-bike": {
    how: "Push and pull with your arms while you pedal. The harder you work, the more resistance you get.",
    cues: ["Sit tall", "Drive with the legs", "Arms help, legs lead"],
  },
  run: {
    how: "Easy running at a pace you could talk at, unless the plan says otherwise.",
    cues: ["Relaxed shoulders", "Short, light steps", "Breathe low"],
  },
};

const ALIAS: Record<string, string> = {
  "bb-back-squat": "back-squat",
  "glute-bridge": "glute-bridges",
  "standing-calf-raise": "standing-calf-raise",
  "tibia-raises": "tibialis-raise",
};

export function howTo(slug: string, name = ""): HowTo | null {
  // "split-squat-l" and "preacher-curl-r" share a how-to with their pair
  const base = slug.replace(/-(l|r)$/, "");
  const hit = H[base] ?? H[ALIAS[base] ?? ""];
  if (hit) return hit;
  // a name fallback for exercises whose slug was made differently
  const byName = name
    .toLowerCase()
    .replace(/\((l|r)\)|\s-\s(l|r)$/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return H[byName] ?? null;
}
