/**
 * Exercise catalogue — every activity the exercise rules can suggest.
 *
 * The rules (exercisePlanModel) decide which of these fit her and when; the AI
 * layer may only pick from the ids the rules allowed. Nothing outside this
 * file can reach her schedule as a suggestion.
 *
 * Sources: ACOG Committee Opinion 804 (exercise in pregnancy and postpartum),
 * WHO 2020 physical activity guidelines (150 min/week moderate, including
 * pregnant and postpartum women), RCOG/NHS postnatal return-to-exercise advice.
 *
 * Fields:
 *   intensity   gentle < light < moderate < vigorous — compared against the
 *               ceiling the rules set for her
 *   flags       what the rules check before allowing it:
 *                 supine   lying flat on the back (avoided from ~16–20 weeks of pregnancy)
 *                 core     direct abdominal loading (not early postpartum)
 *                 impact   running/jumping (not in pregnancy unless already a runner; not <12 weeks postpartum)
 *                 balance  fall risk (avoided late in pregnancy)
 *                 water    pool (not until postnatal bleeding has stopped, ~6 weeks; wound healed)
 *                 wideLeg  wide stance / deep squat (avoided with pelvic girdle pain)
 *                 outdoor  done outside (midday heat note)
 *                 child    needs a child of the right age
 *   restSafe    still fine when everything else is paused (breathing, relaxation)
 *   schedule    the default the suggestion is offered with
 *                 days: 0=Sun … 6=Sat; null = every day
 */

const EVERY_DAY = null;
const MWF = [1, 3, 5];
const TTS = [2, 4, 6];
const TWO_A_WEEK = [2, 5];

const EXERCISES = {
  'brisk-walk': {
    name: 'Brisk walk',
    category: 'cardio',
    intensity: 'moderate',
    minutes: 30,
    flags: ['outdoor'],
    stages: ['planning', 'pregnant', 'new-mother', 'parent', 'general'],
    schedule: { days: [1, 2, 3, 4, 5], time: '06:30' },
    benefit: 'The simplest way to reach 150 minutes a week. Helps blood sugar, mood, sleep and weight gain.',
    steps: [
      'Walk at a pace where you can talk but not sing.',
      'Start with 10 minutes and add 5 minutes a week until you reach 30.',
      'Wear supportive shoes and carry water.',
    ],
  },
  'gentle-walk': {
    name: 'Gentle walk',
    category: 'cardio',
    intensity: 'light',
    minutes: 15,
    flags: ['outdoor'],
    stages: ['loss', 'planning', 'pregnant', 'new-mother', 'parent', 'general'],
    schedule: { days: EVERY_DAY, time: '17:30' },
    benefit: 'Keeps you moving on days when more is not right — helps circulation, constipation and mood.',
    steps: [
      'An easy, comfortable pace — you should be able to sing.',
      'Two short walks are as good as one long one.',
      'Stop and rest if you feel dizzy or short of breath.',
    ],
  },
  'post-meal-walk': {
    name: 'Walk after meals',
    category: 'cardio',
    intensity: 'light',
    minutes: 15,
    flags: [],
    stages: ['planning', 'pregnant', 'new-mother', 'parent', 'general'],
    schedule: { days: EVERY_DAY, time: '20:30' },
    benefit: 'A 10–15 minute walk after eating lowers the blood-sugar rise from that meal more than the same walk at another time.',
    steps: [
      'Start within 30 minutes of finishing your meal.',
      'Easy pace, 10–15 minutes — indoors or out.',
      'After dinner matters most; after every main meal is better still.',
    ],
  },
  'pelvic-floor': {
    name: 'Pelvic floor exercises',
    category: 'pelvic floor',
    intensity: 'gentle',
    minutes: 5,
    flags: [],
    stages: ['loss', 'planning', 'pregnant', 'new-mother', 'parent', 'general'],
    schedule: { days: EVERY_DAY, time: '08:00' },
    benefit: 'Prevents and treats leaking urine in pregnancy and after birth, and supports recovery.',
    steps: [
      'Squeeze as if stopping wind and urine at the same time, lifting up and in.',
      'Hold for up to 10 seconds, then fully relax. Repeat 10 times.',
      'Then 10 quick squeezes. Do the set three times a day — sitting, standing or lying.',
    ],
  },
  'prenatal-yoga': {
    name: 'Prenatal yoga',
    category: 'flexibility',
    intensity: 'light',
    minutes: 25,
    flags: ['balance'],
    stages: ['pregnant'],
    schedule: { days: TTS, time: '07:00' },
    benefit: 'Eases back ache, improves sleep and teaches breathing you can use in labour.',
    steps: [
      'Choose a class or video made for pregnancy.',
      'Skip deep twists, hot rooms and lying flat on your back after the first trimester.',
      'Use a wall or chair for balance poses.',
    ],
  },
  'postnatal-yoga': {
    name: 'Postnatal yoga',
    category: 'flexibility',
    intensity: 'light',
    minutes: 20,
    flags: [],
    stages: ['new-mother'],
    schedule: { days: TTS, time: '10:00' },
    benefit: 'Gently rebuilds posture and core control, and gives you a calm break.',
    steps: [
      'Pick a postnatal class or video — not a general one.',
      'Avoid deep backbends and full planks until your core is back.',
      'Baby can join on the mat.',
    ],
  },
  yoga: {
    name: 'Yoga',
    category: 'flexibility',
    intensity: 'light',
    minutes: 30,
    flags: ['balance'],
    stages: ['planning', 'parent', 'general'],
    schedule: { days: TTS, time: '07:00' },
    benefit: 'Flexibility, strength and stress relief in one session.',
    steps: [
      'A beginner or hatha class is a good start.',
      'Move with your breath; never force a stretch.',
      'Two or three sessions a week is enough to notice a change.',
    ],
  },
  swimming: {
    name: 'Swimming or water walking',
    category: 'cardio',
    intensity: 'moderate',
    minutes: 30,
    flags: ['water'],
    stages: ['planning', 'pregnant', 'new-mother', 'parent', 'general'],
    schedule: { days: TWO_A_WEEK, time: '16:00' },
    benefit: 'The water carries your weight — kind to joints, back and swollen legs.',
    steps: [
      'Breaststroke or walking in chest-deep water are both fine.',
      'Avoid diving and very hot pools or saunas.',
      'Never swim alone if you have fainting spells or seizures.',
    ],
  },
  'stationary-cycle': {
    name: 'Stationary cycling',
    category: 'cardio',
    intensity: 'moderate',
    minutes: 20,
    flags: [],
    stages: ['planning', 'pregnant', 'new-mother', 'parent', 'general'],
    schedule: { days: MWF, time: '07:00' },
    benefit: 'Good cardio without the fall risk of a road bike or the impact of running.',
    steps: [
      'Raise the handlebars so you sit upright.',
      'Steady pace you can talk through — no sprints.',
      'Warm up and cool down for 5 minutes each.',
    ],
  },
  'pelvic-tilt': {
    name: 'Pelvic tilts and cat–cow',
    category: 'mobility',
    intensity: 'gentle',
    minutes: 10,
    flags: [],
    stages: ['planning', 'pregnant', 'new-mother', 'parent', 'general'],
    schedule: { days: EVERY_DAY, time: '21:00' },
    benefit: 'The most reliable home exercise for lower back ache.',
    steps: [
      'On hands and knees, back flat. Breathe in.',
      'Breathe out, tuck your tailbone and round your back gently. Hold 3 seconds.',
      'Return to flat — do not let the back sag. Repeat 10 times.',
    ],
  },
  'side-leg-lift': {
    name: 'Side-lying leg lifts',
    category: 'strength',
    intensity: 'light',
    minutes: 10,
    flags: [],
    stages: ['pregnant', 'new-mother', 'planning', 'general'],
    schedule: { days: MWF, time: '19:00' },
    benefit: 'Strengthens hips and buttocks, which take load off the back and pelvis — done on your side, so safe late in pregnancy.',
    steps: [
      'Lie on your side, head on your arm, knees slightly bent.',
      'Lift the top leg slowly to hip height, then lower. 10–12 times.',
      'Turn over and repeat on the other side.',
    ],
  },
  'supported-squat': {
    name: 'Supported squats',
    category: 'strength',
    intensity: 'light',
    minutes: 10,
    flags: ['wideLeg'],
    stages: ['planning', 'pregnant', 'parent', 'general'],
    schedule: { days: MWF, time: '18:00' },
    benefit: 'Strengthens the legs for carrying weight and helps prepare for labour positions.',
    steps: [
      'Stand with your back to a wall or hold the back of a chair.',
      'Lower as if sitting, only as far as comfortable. Push back up through your heels.',
      '2 sets of 10, resting between.',
    ],
  },
  'birth-ball': {
    name: 'Birth ball circles',
    category: 'mobility',
    intensity: 'gentle',
    minutes: 15,
    flags: ['wideLeg'],
    stages: ['pregnant'],
    schedule: { days: EVERY_DAY, time: '20:00' },
    benefit: 'Keeps the pelvis mobile and eases back pressure in the last weeks.',
    steps: [
      'Sit on the ball with feet flat and hip-width apart; keep something stable within reach.',
      'Circle your hips slowly, 10 times each way, then rock side to side.',
      'Sit tall — it is a good alternative to the sofa in the evening.',
    ],
  },
  'calf-stretch': {
    name: 'Calf and foot stretches',
    category: 'mobility',
    intensity: 'gentle',
    minutes: 5,
    flags: [],
    stages: ['loss', 'planning', 'pregnant', 'new-mother', 'parent', 'general'],
    schedule: { days: EVERY_DAY, time: '21:30' },
    benefit: 'Stretching the calves before bed reduces night-time leg cramps.',
    steps: [
      'Face a wall, hands on it, one foot back with the heel down.',
      'Lean forward until you feel the stretch in the back leg. Hold 30 seconds.',
      'Switch legs. Repeat twice each side.',
    ],
  },
  'ankle-pumps': {
    name: 'Ankle pumps with legs raised',
    category: 'circulation',
    intensity: 'gentle',
    minutes: 10,
    flags: [],
    stages: ['loss', 'pregnant', 'new-mother', 'planning', 'parent', 'general'],
    schedule: { days: EVERY_DAY, time: '16:00' },
    benefit: 'Moves fluid out of swollen feet and ankles and helps circulation when you sit a lot.',
    steps: [
      'Sit with your feet raised on a stool or cushion.',
      'Point your toes away, then pull them back. 30 times.',
      'Circle each ankle 10 times each way.',
    ],
  },
  breathing: {
    name: 'Slow breathing',
    category: 'relaxation',
    intensity: 'gentle',
    minutes: 5,
    flags: [],
    restSafe: true,
    stages: ['loss', 'planning', 'pregnant', 'new-mother', 'parent', 'general'],
    schedule: { days: EVERY_DAY, time: '13:00' },
    benefit: 'Calms anxiety within minutes and is the basis of breathing through contractions.',
    steps: [
      'Sit or lie on your side, one hand on your belly.',
      'Breathe in through the nose for 4, out through the mouth for 6.',
      'Keep going for 5 minutes. Use it whenever you feel tense.',
    ],
  },
  relaxation: {
    name: 'Wind-down relaxation',
    category: 'relaxation',
    intensity: 'gentle',
    minutes: 10,
    flags: [],
    restSafe: true,
    stages: ['loss', 'planning', 'pregnant', 'new-mother', 'parent', 'general'],
    schedule: { days: EVERY_DAY, time: '22:00' },
    benefit: 'Relaxing muscle by muscle before bed helps you fall asleep faster.',
    steps: [
      'Lie on your side in bed with a pillow between your knees.',
      'Tense your feet for 5 seconds, then let go. Work up through legs, hands, shoulders and face.',
      'Finish with a minute of slow breathing.',
    ],
  },
  'light-strength': {
    name: 'Light strength training',
    category: 'strength',
    intensity: 'moderate',
    minutes: 25,
    flags: [],
    stages: ['planning', 'pregnant', 'parent', 'general', 'new-mother'],
    schedule: { days: TWO_A_WEEK, time: '18:00' },
    benefit: 'Twice a week builds the strength you need to carry a baby — and protects bones and blood sugar.',
    steps: [
      'Light weights or water bottles: rows, bicep curls, shoulder presses, seated or standing.',
      '2 sets of 10–12, breathing out as you lift. Never hold your breath.',
      'In pregnancy: no lying flat on your back and no heavy straining.',
    ],
  },
  'core-restore': {
    name: 'Deep core breathing and heel slides',
    category: 'core rehab',
    intensity: 'gentle',
    minutes: 10,
    flags: ['supine'],
    stages: ['new-mother'],
    schedule: { days: EVERY_DAY, time: '10:30' },
    benefit: 'The safe first step to rebuilding the tummy muscles after birth, including a gap (diastasis).',
    steps: [
      'Lie on your back, knees bent. Breathe in and let your belly rise.',
      'Breathe out, gently draw your belly button in and lift your pelvic floor.',
      'Holding that, slide one heel along the floor and back. 8 each side.',
    ],
  },
  'pram-walk': {
    name: 'Walk with the baby',
    category: 'cardio',
    intensity: 'light',
    minutes: 20,
    flags: ['outdoor', 'child'],
    stages: ['new-mother', 'parent'],
    schedule: { days: EVERY_DAY, time: '17:00' },
    benefit: 'Daylight and movement for both of you — one of the best things for postnatal mood.',
    steps: [
      'Pram or a well-fitted carrier. Start with 10 minutes on flat ground.',
      'Add a few minutes each week as you feel stronger.',
      'Stand tall — keep the handle at hip height so you do not stoop.',
    ],
  },
  'active-play': {
    name: 'Active play with your child',
    category: 'cardio',
    intensity: 'moderate',
    minutes: 20,
    flags: ['child'],
    stages: ['parent'],
    schedule: { days: EVERY_DAY, time: '17:00' },
    benefit: 'Chasing, ball games and dancing count as exercise — and your child needs active play every day too.',
    steps: [
      'Ball games, tag, dancing to music, a trip to the playground.',
      'Get moving yourself rather than watching.',
      'Outside is best when it is not too hot.',
    ],
  },
  jogging: {
    name: 'Jogging or an aerobics class',
    category: 'cardio',
    intensity: 'vigorous',
    minutes: 25,
    flags: ['impact', 'outdoor'],
    stages: ['planning', 'parent', 'general', 'new-mother', 'pregnant'],
    schedule: { days: MWF, time: '06:30' },
    benefit: '75 minutes a week of vigorous exercise counts the same as 150 of moderate.',
    steps: [
      'Warm up with 5 minutes of walking.',
      'Alternate 2 minutes jogging and 1 minute walking; build up over weeks.',
      'Stop if you leak urine, feel heaviness in the pelvis or have pain.',
    ],
  },
  stretching: {
    name: 'Morning stretch',
    category: 'mobility',
    intensity: 'gentle',
    minutes: 10,
    flags: [],
    stages: ['loss', 'planning', 'pregnant', 'new-mother', 'parent', 'general'],
    schedule: { days: EVERY_DAY, time: '07:00' },
    benefit: 'Loosens a stiff back, neck and hips — and a good habit to start the day.',
    steps: [
      'Neck rolls, shoulder circles, side bends and gentle hamstring stretches.',
      'Hold each stretch 20–30 seconds; do not bounce.',
      'In pregnancy, stretch gently — ligaments are looser than usual.',
    ],
  },
};

/** Tailoring questions — what the rules cannot read from her record. */
const QUESTIONS = [
  {
    id: 'ex_level',
    text: 'Before now, how active were you?',
    hint: 'Sets how hard and how long the suggestions start.',
    stages: ['loss', 'planning', 'pregnant', 'new-mother', 'parent', 'general'],
    options: [['none', 'Hardly at all'], ['some', 'Some walking or light exercise'], ['regular', 'Regular workouts or running']],
  },
  {
    id: 'ex_limit',
    text: 'Has a doctor told you to limit activity or rest?',
    hint: 'If yes, only gentle suggestions are shown.',
    stages: ['loss', 'pregnant', 'new-mother', 'planning', 'general'],
    options: [['no', 'No'], ['yes', 'Yes']],
  },
  {
    id: 'ex_delivery',
    text: 'How was your baby born?',
    hint: 'A caesarean needs longer before tummy and higher-effort exercise.',
    stages: ['new-mother'],
    options: [['vaginal', 'Vaginal birth'], ['csection', 'Caesarean (C-section)']],
  },
  {
    id: 'ex_pelvic',
    text: 'Do you have pain at the front or back of your pelvis, or leak urine?',
    hint: 'Changes which exercises are safe and adds pelvic floor work.',
    stages: ['pregnant', 'new-mother', 'parent'],
    options: [['no', 'No'], ['pain', 'Pelvic pain'], ['leak', 'Leaking urine'], ['both', 'Both']],
  },
  {
    id: 'ex_time',
    text: 'When do you usually have time to exercise?',
    hint: 'Suggestions are timed to fit.',
    stages: ['loss', 'planning', 'pregnant', 'new-mother', 'parent', 'general'],
    options: [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening']],
  },
];

module.exports = { EXERCISES, QUESTIONS };
