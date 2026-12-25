// The in-house animation standard. The breakdown is written by it, the scene writer moves blocks by it, and
// the reviewer checks every subject against it. It says how things move, never which moves exist: it must
// hold for a person, an octopus, a truck or a falling chain. lib/scene/craft.ts measures what can be measured.
export const ANIMATION_SKILL = `ANIMATION STANDARD (for any body: person, creature, vehicle or object)

ORDER OF THINKING, for every subject in every beat
1. Intent first. A panicked roll and a show-off roll differ in path, spacing and camera. Decide why it moves, then how.
2. Start state and end state. Both are poses someone could draw. The end of one beat is the start of the next.
3. Body. How big, how heavy, what moves it (legs, wings, wheels, an outside pull), which parts are stiff and which are loose.
4. Then path, timing, spacing, weight, what follows, contact.

TIMING
- Gravity is not a style. In the air: seconds = 2 × √(2 × height / 9.8). 0.3 m is 0.5 s, 0.8 m is 0.8 s, 1.2 m is 1 s, 2 m is 1.3 s. A drop takes half of that. Break this only when the plan says slow motion, flight, or an outside force.
- Size sets tempo: twice the size moves about 1.4 times slower. Giants are slow to start and slow to stop; small things are quick and stop dead.
- A person walks at 1.4 m/s (about 2 steps a second), jogs at 3, runs at 5 to 6, sprints at 8.
- An action needs 0.2 s to be seen and an expression 0.5 s. Give the important pose 0.3 to 0.5 s of clear hold.
- Do not give everything the same length. Contrast makes rhythm: slow, slow, fast, hold.

SPACING
- Nothing alive starts or stops at full speed. Ease in out of rest, ease out into rest. In the middle of a run speed is constant.
- A thrown or jumping body is slow at the top and fast at the bottom. A struck body is fastest on the first frame.
- A snap is 1 to 3 frames of travel with a hold before it and after it. Without the holds it reads as a mistake.

PATHS
- Living joints travel in arcs. Straight lines are for machines, pulls, falls and hits.
- A path has one clear shape. If it must change direction, slow down there.

ANTICIPATION, FORCE, FOLLOW-THROUGH
- Before a big action, a smaller one the other way: a crouch before a jump, a lean back before a throw. 0.1 to 0.2 s when quick, 0.3 to 0.6 s when heavy. Skip it only for a surprise or an outside force.
- Force starts somewhere: feet push the ground, hips lead, then chest, then arms, then hands. Never everything at once.
- Landing: the feet touch, then knees and hips sink (more when heavier), then it recovers. 0.2 to 0.5 s.
- Loose parts (hair, tail, cape, chain, bag, antennae) start late, trail behind, pass the stop and swing back. 0.05 to 0.2 s behind.
- Stops overshoot a little and settle. Heavy things settle once and slowly; light things several times and fast.
- Balance: standing, the weight is over the feet. Leaning beyond them means falling or accelerating.

HOLDS
- A living thing is never frozen: it breathes, shifts weight, blinks, looks. Keep that small. Objects may be still.
- While one subject acts, the others react or wait; they do not compete.

STAGING
- One idea at a time. The pose must read as a flat black shape: limbs clear of the body, not hidden behind it.
- Keep the direction of travel the same across a cut unless the turn is shown. Keep eyelines matched.
- Leave space in front of a moving or looking subject. Use depth: something near, the subject, something far.

CONTACT
- Contact changes both sides: weight drops, a surface gives, dust lifts, a prop swings. Feet that carry weight do not slide.
- A held prop moves with the hand from the frame it is touched.

CAMERA
- It moves for a reason and it eases too. Following, it trails by 0.1 to 0.3 s; leading, it goes first to show where. It settles after the subject does.
- Wide lens near the subject makes speed and depth; long lens flattens. Low angle gives power, high angle takes it away.
- Cut in the middle of an action: leave after it has begun and arrive as it carries on, at the same phase, direction and speed.`;

export const SKILL_CHECK = `CROSS-CHECK: before you answer, take each subject in each shot in turn, including objects that move, and hold it against the ANIMATION STANDARD: intent, start and end state, timing against gravity and size, spacing, path, anticipation, follow-through, contact, hold, direction across the cut. Put right what fails, then answer.`;
