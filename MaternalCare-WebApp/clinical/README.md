# The clinical rule library

Every health rule in MaternalCare+ is here: what counts as a danger sign, which
numbers are too high or too low, what to tell her, and how fast she needs help.
The server and the app read the same files, so a rule is written once. Nothing
is stored in a database, and symptom checks on the phone work on a weak
connection.

**This is guidance for getting help in time. It is not a diagnosis, and a doctor
has not yet signed it off.** See [What a doctor still has to confirm](#what-a-doctor-still-has-to-confirm).

## What is in it

| File | What it holds |
|---|---|
| `signs.mother.mjs` | 86 things a mother can report, in English, Bangla and Bangla typed in English letters |
| `signs.child.mjs` | 68 things a parent can report about a baby or child |
| `limits.mjs` | cut-offs for blood pressure, sugar, temperature, pulse and the baby's heartbeat; how long a reading counts; what the forms accept |
| `conditions.mjs` | 47 long-term conditions and past problems, and how each changes the advice |
| `combos.mjs` | 20 pairs that are worse together, such as high pressure with a headache |
| `cadence.mjs` | how often each reading is worth logging at each stage, and the words of the reminders |
| `near.mjs` | words that mean something close together ("stomach" and "hurts so much"), for sentences no fixed phrase covers |
| `actions.mjs` | the urgency levels, what each one tells her to do, the helplines |
| `words.mjs`, `text.mjs` | the sentences she sees |
| `sources.mjs` | where each rule comes from, and whether that page was opened |
| `engine.mjs` | reads her words and numbers and gives one answer |

## How urgent

| Level | She is told |
|---|---|
| `emergency` | Go to hospital now, or call 999 |
| `today` | Be seen by a clinician today |
| `check` | The app did not recognise what she wrote. It says so, and never says she is fine |
| `soon` | Show it to a doctor this week |
| `watch` | What to do at home, and when to come back |

How urgent it is today and how risky the pregnancy is are separate answers. Risk
is low, medium, high, or **not known** when there is no recent blood pressure.

## Life stages

`pregnant`, `new-mother`, `parent`, `planning`, `loss` (after a miscarriage or
stillbirth) and `general`. After a loss there is no week, no kick count and
nothing about the baby.

## Private signs

Thoughts of self-harm, fear of harming the baby, hearing voices, and violence at
home are marked `private`. They are never sent to a guardian and never shown
where someone could read them over her shoulder. Keep the mark when editing.

## Changing a rule

1. Edit the entry. The fields are explained at the top of `signs.mother.mjs`.
   Never rename a `label`: saved symptoms use it.
2. Give it a `src` from `sources.mjs`. If you did not open a page for it, use
   `convention`, and add it to the list below.
3. Add a sentence to `db/fixtures-clinical-sentences.js`: one that must match,
   and one that looks alike but must not.
4. Run `npm run test:rules`. With a **test** database, also `npm run alerts:test`.

## What a doctor still has to confirm

These rest on ordinary practice or a summary, because the original page could
not be opened. Every other sign, pair and cut-off names a page that was read.

**Cut-offs** (`confirm: true` in `limits.mjs`)

| Reading | Rule |
|---|---|
| Blood pressure, not pregnant or recently pregnant | 180/120 emergency; 160/110 seen today |
| Blood pressure, low | under 80/40 emergency; lower number under 60 watched |
| Blood pressure 160/110 in pregnancy and after birth | emergency; taken from a summary of the ACOG guidance |
| Sugar | under 54 emergency; 200 seen today; 300 emergency |
| Sugar, not pregnant | 126 fasting this week; 100 watched |
| Temperature | 40 °C or under 35 °C emergency; 41 °C emergency in a child |
| Baby's heartbeat before birth | under 110 or from 180 emergency; from 161 seen today |

**Mother, emergency:** cord coming out; belly hard and painful all the time;
labour not progressing; placenta not delivered; blue or grey lips; weakness on
one side; hearing or seeing things others do not; coughing blood; snake bite;
burn or electric shock; heat stroke; green or bloody waters. Also leaking urine
or stool after a birth.

**Mother, seen today or sooner in pregnancy:** stiff neck; blood in urine; fall
or blow to the belly; rash illness or contact with one; animal bite; stopped a
regular medicine; skin rash; cough; back ache; constipation.

**Child, emergency:** choking; nearly drowned; snake bite; electric shock;
drooling and cannot swallow.

**Child, seen today:** fall or head injury; burn; many loose stools; screaming
in bouts with legs drawn up; lump in the groin; not using an arm or leg;
sweating while feeding; animal bite; something stuck in the nose or ear; very
thirsty and losing weight; lost a skill; blood or pain when passing urine;
constipation; sore throat.

**Pairs:** `bleeding_pain`, `meningitis`, `ketoacidosis`, `praevia_bleed`,
`scar_pain`, `injury_plus`.

**All 47 conditions:** how many points each adds to the risk score, and how much
exercise it allows, are judgement and carry no source of their own.

**Also:** the reasons not to exercise (`models/data/exerciseCatalog.js`), and the
Bangladesh vaccine schedule (`models/data/vaccineCatalog.js`), which was checked
against news reports and not the official schedule.

## What it cannot do

- No list covers every illness. What it does not recognise is answered with "we
  could not tell", never with "you are fine".
- Reading her sentences is not perfect. On sentences it had not seen, it gave
  the right urgency for 81 of 94 and 60 of 80, and missed 5 in each set. Those
  sentences are now tests, so they no longer measure it. Only new ones, best
  written by mothers, would.
- An account can hold several children, but only the youngest is checked.
- Urgent advice is in Bangla and English. Exercise, food and week-by-week text
  is English only.

## Checked against published data

`db/test-care-plan.js` runs the rules over the UCI Maternal Health Risk dataset
(1,014 women, Bangladesh). None of the 272 labelled "high risk" comes out as low
here. More than half of those labelled "low risk" are also flagged, because the
dataset's sugar values do not look fasting (none is under 108 mg/dL) and because 140/90 counts as high in
pregnancy.
