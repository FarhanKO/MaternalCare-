import type { ArticleText } from '@/data/reading';

/** The articles in English, by id. Titles, stages and weeks are in data/reading.ts. */
const en: Record<string, ArticleText> = {
  'a-nausea': {
    hook: 'It peaks around week 9 and is the one symptom that reliably improves on its own.',
    why: 'Nausea tracks the hormone hCG, which rises steeply in the first weeks and then falls away — which is why most people turn a corner somewhere between weeks 12 and 16. It is unpleasant rather than dangerous, and it is not a sign anything is wrong. What matters is keeping fluids down.',
    steps: [
      ['Eat before you get up', 'Keep dry crackers by the bed. An empty stomach makes it worse, and the dip is deepest overnight.'],
      ['Small and often beats three meals', 'Something every two hours, even a few bites, keeps blood sugar from swinging.'],
      ['Sip, do not gulp', 'Large drinks fill the stomach and come back. Small mouthfuls through the day add up to more.'],
      ['Ginger genuinely helps some people', 'Tea, biscuits or capsules — worth trying before anything stronger.'],
    ],
    caution: 'If you cannot keep fluids down for a day, are losing weight, or your urine is dark and scant, that is hyperemesis and it needs treating — go to your clinic rather than waiting it out.',
  },
  'a-scan': {
    hook: 'It is the measurement that fixes your due date — and every date after it is counted from this one.',
    why: 'Cycle length varies, so the date worked out from your last period can be off by a week or more. The scan measures the baby crown to rump, which is remarkably consistent between pregnancies at this stage, and the due date is reset to that. It also confirms how many babies there are and where the placenta has settled.',
    steps: [
      ['Come with a full bladder', 'It lifts the uterus into view. Your clinic will say how much to drink and when.'],
      ['Expect the date to move', 'A shift of a few days either way is normal and is not a sign of a problem.'],
      ['Nuchal translucency is optional', 'A screening measurement at the back of the neck, usually offered alongside a blood test. You can decline it.'],
      ['Ask for the report, not just the photo', 'The measurements go in your notes and are what later scans are compared against.'],
    ],
  },
  'a-movements': {
    hook: 'There is no magic number. What matters is your baby’s own pattern, and a change to it.',
    why: 'Advice used to be "ten kicks a day", and it was dropped because it is not what the evidence supports. Babies establish an individual rhythm by around 24 to 28 weeks. A reduction in that rhythm can be the earliest sign the placenta is not working as well as it should, which is why it is the one thing worth calling about the same day.',
    steps: [
      ['Learn the pattern, not a target', 'Notice when your baby is usually busy. For most people it is evening and after meals.'],
      ['Lie on your side to check', 'If you are unsure, lie down on your left and focus for a while. Movements are easier to feel than to see.'],
      ['Do not use cold drinks or sugar to provoke a kick', 'It does not reliably work, and it delays the call that does.'],
      ['Call the same day, every time', 'Never wait until morning, and never feel it is a fuss. Repeated checks are expected and welcomed.'],
    ],
    caution: 'Reduced movement is always worth a same-day call to your maternity unit — no matter how many times you have already rung.',
  },
  'a-sleep': {
    hook: 'From 28 weeks, the position you fall asleep in matters more than any other habit you can change tonight.',
    why: 'Lying flat on your back lets the weight of the uterus press on the vena cava, the large vein returning blood to your heart. That reduces blood flow to the placenta. Large studies link going to sleep on your back after 28 weeks with a higher stillbirth risk — and it is one of the few risks you can change for free, tonight.',
    steps: [
      ['Either side is fine', 'Left is often quoted, but research shows left or right both work. What matters is not flat on your back.'],
      ['Pillow between the knees', 'Keeps the hips stacked and takes the pull off your lower back.'],
      ['Pillow under the bump', 'A small one supports the weight so your abdomen is not dragging downward.'],
      ['Waking on your back is fine', 'You have not done harm. Simply settle back onto your side. It is the position you fall asleep in that counts.'],
    ],
    caution: 'If you cannot get comfortable on your side at all, or you wake breathless, mention it at your next appointment.',
  },
  'a-iron': {
    hook: 'Your baby stockpiles enough iron in the final weeks to last their first six months of life.',
    why: 'Blood volume rises by almost half during pregnancy, so the same iron is spread thinner. At the same time your baby is drawing iron across the placenta to build their own stores. Low iron is easy to miss because the symptoms — tiredness, breathlessness, feeling cold — look like ordinary pregnancy.',
    steps: [
      ['Pair iron with vitamin C', 'Orange juice, tomato, or peppers alongside the tablet can multiply absorption several times over.'],
      ['Keep tea and coffee apart from it', 'Tannins bind iron. Leave an hour either side of the tablet.'],
      ['Take it at the time you tolerate', 'If it makes you queasy in the morning, night works just as well.'],
      ['Ask for a check', 'A haemoglobin test at your next visit tells you far more than guessing from symptoms.'],
    ],
    caution: 'Never start or double an iron supplement on your own — too much iron has its own risks.',
  },
  'a-glucose': {
    hook: 'It is offered between 24 and 28 weeks, and a raised result is common, manageable and not your fault.',
    why: 'Pregnancy hormones make your body less responsive to insulin so more sugar reaches the baby. For most people the pancreas compensates. When it cannot, blood sugar rises — gestational diabetes. Untreated it can grow the baby larger than is safe for birth, so it is screened for routinely.',
    steps: [
      ['Follow the fasting instructions', 'If your clinic asks you to fast, do it — eating skews the result and you may need to repeat it.'],
      ['Expect a sweet drink and a wait', 'Blood is taken, you drink glucose, then blood is taken again after an hour or two.'],
      ['Bring something to do', 'You cannot eat or walk far during the wait.'],
      ['A positive result is manageable', 'Most people control it with diet and monitoring alone.'],
    ],
  },
  'b-latch': {
    hook: 'Feeding should feel like tugging, not pinching. Pain is information, not something to push through.',
    why: 'A shallow latch means baby is drawing on the nipple rather than the breast tissue behind it. That hurts you and empties the breast poorly, which lowers supply. A deep latch fixes both at once.',
    steps: [
      ['Nose to nipple', 'Line baby up so they tip their head back and lead with the chin, not the nose.'],
      ['Wait for a wide mouth', 'Bring baby to you at the moment the mouth is widest, like a yawn.'],
      ['Chin buried, nose clear', 'More areola visible above the top lip than below the bottom one.'],
      ['Listen for swallowing', 'A rhythmic suck-swallow-pause beats fast fluttery sucking.'],
    ],
    caution: 'Cracked or bleeding nipples are not a normal stage. Ask for a feeding assessment.',
  },
  'b-tummy': {
    hook: 'Start from the first week — a minute at a time counts, and your chest is a valid surface.',
    why: 'Time on the front builds the neck, shoulder and trunk strength needed to roll, sit and crawl, and it takes pressure off the back of the skull. Babies who protest usually need shorter, more frequent sessions rather than none.',
    steps: [
      ['Chest-to-chest first', 'Lie back and put baby on your chest. It is tummy time and it is easier for them.'],
      ['Little and often', 'Three to five short sessions a day beats one long unhappy one.'],
      ['Get down to their level', 'Your face is the most motivating thing in the room.'],
      ['Pick their good hour', 'After a nap and a nappy change, not when hungry or overtired.'],
    ],
    caution: 'Only while the baby is awake and you are beside them. For sleep, always on the back.',
  },
  'c-cycle': {
    hook: 'There are only about six days each cycle when conception is possible — and they end on ovulation day.',
    why: 'An egg survives around 24 hours, but sperm can survive up to five days in fertile cervical mucus. That makes the days *before* ovulation more useful than the day after it.',
    steps: [
      ['Track cycle length first', 'Two or three cycles gives you a usable average before you predict anything.'],
      ['Watch cervical mucus', 'Clear and stretchy, like raw egg white, signals the fertile days.'],
      ['Aim for every other day', 'Across the fertile window this performs as well as daily and is far less pressure.'],
      ['Start folic acid now', 'It protects the neural tube, which closes before most people know they are pregnant.'],
    ],
  },
  'd-sleep': {
    hook: 'Most toddler bedtime battles are a schedule problem, not a behaviour problem.',
    why: 'An overtired child produces more cortisol, which makes falling asleep harder — the opposite of what tiredness suggests. Matching the nap and bedtime to actual sleep need usually settles it faster than any technique.',
    steps: [
      ['1–2 years: 11–14 hours', 'Usually one afternoon nap.'],
      ['3–5 years: 10–13 hours', 'Naps drop away for most children in this window.'],
      ['Watch the wake window', 'Overtired looks like wired, not sleepy.'],
      ['Same order every night', 'Predictable sequence matters more than exact timing.'],
    ],
  },
  'e-body': {
    hook: 'Bleeding and cramps that slowly ease are expected. Bleeding that gets heavier is not.',
    why: 'The womb sheds its lining and shrinks back over one to two weeks, longer after a later loss. Hormones fall quickly, which can bring tears, sweats and tiredness, and milk may come in after a loss from the middle months.',
    steps: [
      ['Expect it to get lighter', 'Like a period at first, then spotting. Use pads, not tampons, while you bleed.'],
      ['Eat for the blood you lost', 'Meat, liver, eggs, lentils and dark leaves, and iron tablets if you were given them.'],
      ['If milk comes', 'A firm bra and cool cloths. Do not press it out, because that makes more.'],
      ['Ask about your blood group', 'If it is negative you may need an anti-D injection, best within 72 hours.'],
    ],
    caution: 'Go to hospital now if you soak a pad in an hour, faint, have severe belly pain, or have a fever.',
  },
  'e-grief': {
    hook: 'Feeling nothing, anger, relief or guilt are all ordinary. So is feeling fine one day and not the next.',
    why: 'People often expect to be over an early loss within days, and are told they should be. Partners may grieve differently and at a different pace, which can look like not caring.',
    steps: [
      ['It was not caused by you', 'Most early losses happen because the pregnancy could not develop. Work, food and worry do not cause them.'],
      ['Decide who tells people', 'Ask one person to pass the news on, so you do not have to repeat it.'],
      ['Mark it if you want to', 'A name, a prayer, a letter, or nothing at all. There is no right way.'],
      ['Know when it is more than grief', 'Low most days for two weeks, not sleeping or eating, or feeling hopeless can be treated.'],
    ],
    caution: 'If you think of harming yourself, tell someone now. Kaan Pete Roi, 09612-119911, listens. For an emergency, call 999.',
  },
  'e-visit': {
    hook: 'One visit in the first two weeks answers most of what keeps people awake.',
    why: 'The visit checks that the womb is empty, that there is no infection, and that you are not short of blood. It is also the time to ask what happened, if you want to know.',
    steps: [
      ['Do I need any treatment?', 'A scan or a blood test shows whether anything is left behind.'],
      ['Do I need tests?', 'Usually after a later loss, a stillbirth, or two or more losses.'],
      ['When can we have sex, and which contraception?', 'You can become pregnant again within weeks, before the next period.'],
      ['What about another pregnancy?', 'Only if you want to ask. Many people are told to wait until they feel ready; ask what applies to you.'],
    ],
  },

  /* ---------------------------------------------------------- pregnant */
  'p-first': {
    hook: 'The first visit is best in the first 12 weeks, even if you feel perfectly well.',
    why: 'The World Health Organization advises at least eight visits in a pregnancy, starting in the first 12 weeks. The first one sets your dates and finds the things that are easy to treat early, such as low blood, high pressure or an infection.',
    steps: [
      ['Take what you have', 'The first day of your last period, old reports, and every medicine you take, herbal ones too.'],
      ['Ask for the basic tests', 'Blood pressure, haemoglobin, blood group, blood sugar and urine.'],
      ['Ask about iron and folic acid', 'They are advised every day in pregnancy. Take the amount you are given.'],
      ['Fix the next visit before you leave', 'Ask when your first scan should be. One scan before 24 weeks is advised for everyone.'],
    ],
    caution: 'Bleeding, strong pain low in the belly or on one side, or fainting in early pregnancy needs a hospital the same day.',
  },
  'p-danger': {
    hook: 'Most aches in pregnancy pass. These few do not wait for the next visit.',
    why: 'Serious problems in pregnancy often begin with one clear sign. Families lose the most time deciding whether to go. Agree now that any one of these is enough.',
    steps: [
      ['Bleeding or leaking water', 'Any fresh bleeding, or water coming from the vagina, at any week.'],
      ['Head and eyes', 'A severe headache that will not go, blurred vision, flashing lights, or a fit.'],
      ['Breath, chest and belly', 'Trouble breathing, chest pain, or belly pain that is strong or will not stop.'],
      ['Fever, or a quieter baby', 'A high fever, or a baby who moves less than is usual for them.'],
    ],
    caution: 'With any of these go to a hospital now, day or night. Call 999 for an ambulance.',
  },
  'p-bp': {
    hook: 'High pressure in pregnancy usually feels like nothing at all, so it has to be measured.',
    why: 'Pre-eclampsia is high blood pressure that begins in pregnancy, most often after 20 weeks. It can harm the mother and slow the baby’s growth. It is more likely in a first pregnancy, with twins, after 40, or if you had it before. Found early, it can be watched and treated.',
    steps: [
      ['Measure it the same way each time', 'Sit for five minutes, feet flat, arm resting at the height of your heart. Write the number down.'],
      ['Go to every visit', 'Pressure and urine are checked together, because the two tell more than either alone.'],
      ['Keep taking what was prescribed', 'Never stop a pressure medicine, or start aspirin, without your doctor.'],
      ['Tell them about last time', 'If you had high pressure in an earlier pregnancy, say so at the first visit.'],
    ],
    caution: 'A severe headache, blurred vision, pain under the ribs, sudden swelling of the face or hands, or a reading of 160/110 or more: go to hospital now.',
  },
  'p-sugar': {
    hook: 'Most of the work is done by what you eat, when you eat it, and a walk afterwards.',
    why: 'In some pregnancies the body cannot keep blood sugar steady. It usually settles after the birth. Until then, steady sugar keeps the baby from growing too large and makes the birth safer for both of you.',
    steps: [
      ['Do not skip meals', 'Three smaller meals with small snacks between keep sugar steadier than two large plates.'],
      ['Half the plate vegetables', 'Then a smaller share of rice or ruti, with dal, fish, egg or meat.'],
      ['Leave out sweet drinks', 'Juice, soft drinks and sweet tea raise sugar the fastest.'],
      ['Move most days', 'A walk after meals helps, unless your doctor has told you to rest.'],
      ['Test when you were told to', 'Write each number beside what you ate. That page is what your doctor needs.'],
    ],
    caution: 'If your numbers stay high, tell your doctor within days, not at the next visit. Tablets or insulin are common and safe when prescribed.',
  },
  'p-plan': {
    hook: 'Five decisions made on a quiet evening save hours on the day.',
    why: 'When something goes wrong at a birth, the delay is often at home: who decides, how to go, who pays. A plan made early removes all three.',
    steps: [
      ['Where', 'Choose the hospital or clinic, and know which one near you can operate and give blood.'],
      ['How', 'Save two drivers’ numbers. Ask what is open at night.'],
      ['Money', 'Put some aside now, a little each week.'],
      ['Blood', 'Know your group, and find two people who could give the same.'],
      ['Who', 'Who comes with you, who stays with the children, and who may decide if you cannot.'],
    ],
    caution: 'Pack a bag by 36 weeks: your card and reports, clothes, pads, and clean soft cloths for the baby.',
  },
  'p-labour': {
    hook: 'Real labour gets stronger, longer and closer together. Practice tightenings fade when you rest.',
    why: 'Early labour can last many hours, sometimes days, and is usually easiest at home. Knowing when that changes saves both a wasted journey and a rushed one.',
    steps: [
      ['Time them', 'From the start of one tightening to the start of the next, for half an hour.'],
      ['Call at five minutes', 'When they come every five minutes or closer, ring the hospital and get ready to go.'],
      ['When the waters break', 'Go in, even without pains. Note the time and the colour.'],
      ['Eat, drink and rest early on', 'Light food and sips of water. You will need the strength later.'],
    ],
    caution: 'Go now if you bleed, the water is green or brown, the baby moves less, a pain lasts more than two minutes, or it is before 37 weeks.',
  },
  'p-overdue': {
    hook: 'A due date is an estimate. Many babies come after it, but from 41 weeks you should not simply wait.',
    why: 'After 41 weeks the placenta may begin to work less well, and the risk to the baby slowly rises. That is why starting labour in hospital is usually offered at 41 weeks.',
    steps: [
      ['See your doctor this week', 'Ask for the baby’s heartbeat, the water around the baby and your pressure to be checked.'],
      ['Ask about starting labour', 'How it is done, which day, and what happens if you would rather wait.'],
      ['Check the dates', 'Take your first scan. It is the best guide to how far along you are.'],
      ['Feel for movements every day', 'The usual pattern should not slow down before the birth.'],
      ['Try nothing at home', 'Castor oil and herbal mixtures can make you ill. They are not a safe way to start labour.'],
    ],
    caution: 'Fewer movements, bleeding, leaking water or a severe headache: go to hospital today. Past 42 weeks, go today even if you feel well.',
  },
  'p-mind': {
    hook: 'Being sad or frightened in pregnancy is common, and it is not a failing.',
    why: 'Some change of mood is ordinary. Feeling low most of the time, or no longer enjoying anything, can be depression. It responds well to help, and left alone it can carry on after the birth.',
    steps: [
      ['Say it to one person', 'Someone who listens rather than corrects. Saying it aloud makes it smaller.'],
      ['Tell your doctor', 'It is part of pregnancy care, like blood pressure.'],
      ['Protect sleep and food', 'Both lift mood more than they seem to. Ask for help with the house.'],
      ['Keep taking your medicine', 'If you already take something for mood, do not stop it without your doctor.'],
    ],
    caution: 'If you think of harming yourself, tell someone now. Kaan Pete Roi, 09612-119911, listens. In an emergency call 999.',
  },
  'p-food': {
    hook: 'You do not need to eat for two. You need a little more variety on the same plate.',
    why: 'The baby takes what it needs from you, so gaps in your food show up in you first, as tiredness and low blood. Ordinary food from the bazaar covers most of it.',
    steps: [
      ['Protein every day', 'Egg, fish, meat, dal or beans. An egg and a bowl of dal is a good start.'],
      ['Colour on every plate', 'Leafy greens, pumpkin, carrot and whatever fruit is in season.'],
      ['Drink through the day', 'Keep a bottle in sight. Pale urine means you are drinking enough.'],
      ['Go easy on tea and coffee', 'Two small cups a day is a sensible limit, and not with meals.'],
      ['Cook it through', 'No raw or half-cooked egg, meat or fish, and only boiled or pasteurised milk.'],
    ],
    caution: 'If you cannot keep food or water down for a day, go to your clinic.',
  },
  'p-vaccine': {
    hook: 'The tetanus vaccine you take now protects the baby in the first weeks of life.',
    why: 'Tetanus can reach a newborn through the cord. Your body makes the protection and passes it across before the birth. How many doses you need depends on the ones you have already had.',
    steps: [
      ['Find your old card', 'Doses from school or an earlier pregnancy count.'],
      ['Ask early', 'If you need two, they are given four weeks apart, the second at least two weeks before the birth.'],
      ['Look at your vaccine list here', 'Your vaccine list in this app shows what is due for you, and when.'],
      ['Ask which ones to leave', 'Some vaccines, such as the one for rubella, are given after the birth instead.'],
    ],
  },
  'p-breathing': {
    hook: 'Controlled asthma is safe for the baby. Asthma without its medicine is not.',
    why: 'In pregnancy asthma may get better, worse or stay the same. Most inhalers are safe, and stopping them can mean a smaller baby. Smoke from cooking and cigarettes makes breathing harder for you, and is linked with low birth weight.',
    steps: [
      ['Keep using your inhaler', 'As it was prescribed, also on the days you feel well.'],
      ['Move the smoke', 'Cook where air passes through, stand back from the fire, or use gas or electricity when you can.'],
      ['No smoking near you', 'Ask everyone at home to smoke outside, away from the door.'],
      ['On hazy days', 'Do the outdoor work early, and keep the windows by the road closed.'],
    ],
    caution: 'If you need the inhaler more often, or wake at night coughing, see a doctor this week. If it does not help, go to hospital now.',
  },

  /* -------------------------------------------------------- new mother */
  'm-danger': {
    hook: 'The weeks after a birth carry more risk for the mother than people expect.',
    why: 'Bleeding, infection and high blood pressure can all begin after you are home, when everyone is looking at the baby. Someone should be looking at you as well.',
    steps: [
      ['Bleeding', 'It should lighten week by week. Soaking a pad in an hour, or large clots, is not normal.'],
      ['Fever or a bad smell', 'A fever, or discharge that smells, can mean an infection of the womb.'],
      ['Head and eyes', 'A severe headache or blurred vision can be high blood pressure, even if yours was normal before.'],
      ['A leg or the chest', 'One swollen, painful leg, chest pain or trouble breathing can be a clot.'],
    ],
    caution: 'Go to hospital now with any of these, and say on arrival that you have just given birth.',
  },
  'm-newborn': {
    hook: 'A sick newborn often does not cry more. They go quiet and stop feeding.',
    why: 'In the first weeks an illness can become serious within hours. These are the signs the World Health Organization asks families to learn.',
    steps: [
      ['Feeding', 'Does not feed, or has clearly stopped feeding well.'],
      ['Breathing', 'Sixty breaths or more in a minute while calm, or the chest pulling in with each breath.'],
      ['Warmth', 'A temperature of 37.5 °C or more, or under 35.5 °C.'],
      ['Movement', 'A fit, or moving very little even when touched.'],
      ['Colour', 'Yellow on the first day, or yellow palms and soles at any time.'],
    ],
    caution: 'Any one of these means hospital now. Keep the baby warm against your skin on the way, and keep offering the breast.',
  },
  'm-mood': {
    hook: 'Tears in the first days are common. Still low after two weeks is a reason to ask for help.',
    why: 'Hormones fall fast after a birth and sleep is broken, so many mothers feel tearful for some days. When it stays longer than two weeks, or gets worse, it may be postnatal depression. It can begin any time in the first year, and it is treatable.',
    steps: [
      ['Notice what has changed', 'Sad most of the day, no joy in anything, guilt, or feeling far away from the baby.'],
      ['Tell someone plainly', 'Say: “I am not all right.” Your partner, a sister, a friend or your doctor.'],
      ['Hand over one feed or one chore', 'Four hours of sleep in one stretch helps more than advice.'],
      ['Ask about treatment', 'Talking helps, and there are medicines that can be used while breastfeeding.'],
    ],
    caution: 'If you think of harming yourself or the baby, or see or hear things others do not, get help now. Call 999. Kaan Pete Roi, 09612-119911, listens.',
  },
  'm-safe-sleep': {
    hook: 'On the back, on a flat firm surface, near you. Every sleep, day and night.',
    why: 'Sudden death in sleep is rare, and these habits make it rarer. The first six months matter most.',
    steps: [
      ['Always on the back', 'Not on the side or front, until the baby can roll both ways alone.'],
      ['Their own flat place', 'In the same room as you for the first six months.'],
      ['Nothing soft around the face', 'No pillow, thick quilt or toys. A mosquito net is fine if it is pulled tight.'],
      ['Not too hot', 'Feel the chest or the back of the neck. If it is damp, take off a layer.'],
      ['Never on a sofa', 'Do not fall asleep with the baby on a sofa or a chair.'],
    ],
    caution: 'Do not share a bed with the baby if either of you smokes, or has taken medicine that makes you sleepy.',
  },
  'm-vaccine': {
    hook: 'The first vaccines are free, and they start in the first weeks of life.',
    why: 'Babies are most at risk from whooping cough, tuberculosis and pneumonia when they are smallest. Each dose builds on the one before, so the dates matter.',
    steps: [
      ['Get the card', 'Ask for the baby’s EPI card and keep it safe. Take a photo of it too.'],
      ['See the dates here', 'The vaccine list in this app counts them from the baby’s birth date.'],
      ['Late is better than never', 'If you missed one, go to the next session. You do not start again.'],
      ['Afterwards', 'A sore leg and a mild fever for a day or two are common. Feed often and cuddle.'],
    ],
    caution: 'Trouble breathing, a swollen face or a fit after a vaccine is rare, and needs a hospital at once.',
  },
  'm-rest': {
    hook: 'You cannot mend the nights yet, but you can shorten the gap.',
    why: 'Newborns wake day and night, and it is not a sign that you are doing anything wrong. Going long without sleep lowers mood and patience and slows healing, so rest is part of your recovery.',
    steps: [
      ['Lie down when the baby sleeps', 'At least once a day, even if you do not sleep. The dishes can wait.'],
      ['Share one waking', 'Someone else can change, burp and settle the baby after the feed.'],
      ['Keep the night dull', 'Low light, a quiet voice, no phone. Both of you go back to sleep sooner.'],
      ['Say yes to help', 'Ask visitors for a meal or an hour with the baby, not for company.'],
    ],
    caution: 'If you cannot sleep even when the baby does, or feel low most of the day, tell a doctor. It can be an early sign of depression.',
  },
  'm-pressure': {
    hook: 'High blood pressure can begin after the birth, even if it was normal all through.',
    why: 'Pre-eclampsia can appear in the days and weeks after a baby is born. It is easy to miss, because a headache and tiredness seem natural with a newborn.',
    steps: [
      ['Keep measuring', 'At least until your check-up at six weeks, or as long as your doctor asks.'],
      ['Take the medicine to the end', 'Some mothers need it for several weeks. Ask before you stop.'],
      ['Ask if it suits breastfeeding', 'There are pressure medicines that do. Do not stop either one on your own.'],
      ['Remember it for later', 'Have your pressure checked every year, and tell the doctor early in any other pregnancy.'],
    ],
    caution: 'A severe headache, blurred vision, pain under the ribs, trouble breathing, or 160/110 or more: go to hospital now.',
  },
  'm-sugar': {
    hook: 'Sugar that rose in pregnancy usually settles after the birth. One test proves it.',
    why: 'If you had diabetes in pregnancy, you are more likely to have it again in another pregnancy, and to develop type 2 diabetes later. Knowing early gives you years to prevent it.',
    steps: [
      ['Take the test', 'Between six and thirteen weeks after the birth, even if you feel well.'],
      ['Then once a year', 'If the first is normal, repeat it every year.'],
      ['Eat as you learned to', 'Smaller rice, more vegetables, no sweet drinks.'],
      ['Tell the next doctor', 'If you become pregnant again, say it at the very first visit.'],
    ],
    caution: 'Great thirst, passing a lot of urine, or losing weight without trying: have your sugar tested this week.',
  },

  /* ---------------------------------------------------------- planning */
  'c-folic': {
    hook: 'The one tablet that works best before you know you are pregnant.',
    why: 'The baby’s brain and spine form in the first weeks, often before a missed period. Folic acid lowers the chance of a serious fault there, so it is advised for about three months before, and through the first 12 weeks.',
    steps: [
      ['Start now', 'Ask at a pharmacy or clinic for the everyday folic acid tablet for women planning a pregnancy.'],
      ['Tie it to a habit', 'Beside your toothbrush, or with breakfast.'],
      ['Ask if you need more', 'With diabetes, epilepsy, thalassaemia, or a spine problem in the family, a doctor may give a stronger one.'],
      ['Food helps too', 'Leafy greens, lentils and beans, as well as the tablet and not in its place.'],
    ],
  },
  'c-check': {
    hook: 'One visit before you try can make the first three months much safer.',
    why: 'Pressure, sugar, thyroid and low blood are all easier to put right before a pregnancy than during one. Some medicines also need changing first.',
    steps: [
      ['List every medicine', 'From the pharmacy and herbal ones too. Do not stop any before you have asked.'],
      ['Ask for the basic tests', 'Pressure, haemoglobin, sugar and blood group. Ask whether you both need a thalassaemia test.'],
      ['Check your vaccines', 'Rubella has to be finished at least a month before you become pregnant.'],
      ['Both of you', 'Stopping smoking and tobacco helps, his as well as yours.'],
    ],
    caution: 'With diabetes, epilepsy, heart or kidney disease, see your doctor before you stop contraception.',
  },
  'c-help': {
    hook: 'Most couples conceive within a year. After that, both of you should be tested.',
    why: 'About one couple in seven finds it hard to conceive. The cause may be hers, his, both or never found. It is nobody’s fault, and testing only her wastes months.',
    steps: [
      ['When to go', 'After a year of trying. Sooner if you are 36 or over, or your periods are far apart or absent.'],
      ['Go together', 'His test is simple and quick, and should be among the first.'],
      ['Take your dates', 'Six months of period dates tells the doctor a great deal.'],
      ['Until then', 'Every two or three days through the month is enough. You need not count exact days.'],
    ],
    caution: 'Severe period pain, pain during sex, or an earlier infection or operation in the belly: do not wait a year.',
  },

  /* ------------------------------------------------------------ parent */
  'k-vaccine': {
    hook: 'If you are not sure what your child has had, the card or the centre can tell you today.',
    why: 'A missed dose leaves a gap that nobody can see until an illness comes. It can nearly always be made up, without starting again.',
    steps: [
      ['Find the card', 'If it is lost, the EPI centre that gave the doses may have a record.'],
      ['Mark what is done', 'In this app’s vaccine list. It then shows what is left and when.'],
      ['Go on the next session day', 'Vaccines in the national programme are free.'],
      ['A cold is no reason to wait', 'Only a child who is really ill should come back later. Ask the vaccinator.'],
    ],
  },
  'k-diarrhoea': {
    hook: 'It is the lost water that harms, not the loose stool. Replace it from the first hour.',
    why: 'Most diarrhoea stops by itself in some days. Oral saline replaces the water and salt, and zinc shortens the illness.',
    steps: [
      ['Mix saline exactly', 'One packet in the full amount of clean water on the label. Too little water is dangerous.'],
      ['Small sips, often', 'After every loose stool. If the child vomits, wait ten minutes and go slower.'],
      ['Ask for zinc', 'It is given for 10 to 14 days, also after the stools have stopped.'],
      ['Keep feeding', 'Breast milk, and the food the child likes. Do not starve a loose stomach.'],
    ],
    caution: 'Go to hospital if the child is very sleepy, cannot drink, has sunken eyes, blood in the stool, or keeps vomiting.',
  },
  'k-cough': {
    hook: 'Most coughs are colds. Count the breaths to tell when it is more.',
    why: 'Pneumonia kills more children than any other infection, and it can be treated when it is caught early. Fast breathing is the sign parents can check at home.',
    steps: [
      ['Count for a full minute', 'While the child is calm or asleep. Watch the belly rise.'],
      ['Know the limit', 'Under one year, 50 or more is fast. From one to five years, 40 or more is fast.'],
      ['Look at the chest', 'If the lower chest pulls in with each breath, it is serious.'],
      ['Keep the air clean', 'No cigarette or cooking smoke in the room where the child sleeps.'],
    ],
    caution: 'Fast breathing: see a doctor today. Chest pulling in, blue lips, not drinking or a fit: go to hospital now.',
  },
  'k-food': {
    hook: 'A small stomach needs small meals, often, with something more than rice in each.',
    why: 'Children grow fastest in the first two years. Rice alone fills them without feeding them. Egg, fish, dal and vegetables are what build height, blood and brain.',
    steps: [
      ['Two to three meals at 6 to 8 months', 'Soft and thick, along with breast milk.'],
      ['Three to four meals from 9 months', 'And one or two snacks, such as banana or boiled egg.'],
      ['Add one builder each time', 'Egg, fish, meat, dal or yoghurt, with a spoon of oil.'],
      ['Leave out the packets', 'Chips, sweet drinks and biscuits take the room of food.'],
      ['Let them lead a little', 'Offer again another day. Do not force, and turn the phone off.'],
    ],
    caution: 'No weight gained in two months, or clothes getting looser: have the child weighed and seen.',
  },
  'k-fever': {
    hook: 'How the child is behaving tells you more than the number on the thermometer.',
    why: 'A fever is 38 °C or more, and is usually the body fighting a simple infection. It mostly passes in one to four days. In very small babies it can be the first sign of something serious.',
    steps: [
      ['Give plenty to drink', 'Breast milk, water, saline or soup, a little at a time.'],
      ['Light clothes', 'Do not wrap a hot child. Cold baths are not needed.'],
      ['Medicine for comfort', 'Paracetamol by the child’s weight, as the label or doctor says. Never aspirin.'],
      ['In dengue season', 'Avoid ibuprofen until a doctor has ruled dengue out.'],
    ],
    caution: 'Under 3 months with 38 °C, 3 to 6 months with 39 °C, or a fever for 5 days: see a doctor today. A stiff neck, a rash that does not fade when pressed, a fit or hard breathing: go now.',
  },

  /* ------------------------------ only when her own record points to it */
  'g-pressure': {
    hook: 'You cannot feel high blood pressure. Only a cuff can tell you.',
    why: 'Over years it strains the heart, the kidneys and the brain. Small habits bring it down, and medicine does the rest when it is needed.',
    steps: [
      ['Measure it calmly', 'Seated, after five quiet minutes, on different days. One high number is not yet a diagnosis.'],
      ['Know your line', '140/90 or more at a clinic, or 135/85 or more at home, needs a doctor.'],
      ['Less salt', 'Under a teaspoon a day in all, counting pickles, chips and salt on the plate.'],
      ['Walk', 'Half an hour, five days a week.'],
    ],
    caution: 'With a very high reading and a severe headache, chest pain, weakness on one side or blurred vision, go to hospital now.',
  },
  'g-sugar': {
    hook: 'High sugar can be quiet for years. A simple blood test finds it.',
    why: 'Being very tired or thirsty, passing more urine, losing weight without trying and slow-healing cuts are the common signs. Many people have none.',
    steps: [
      ['Confirm it', 'One high number needs a proper test. Ask for a fasting sugar or an HbA1c.'],
      ['Change the drink first', 'Water in place of soft drinks, juice and sweet tea is the biggest single step.'],
      ['Make the rice smaller', 'And the vegetables larger. Brown rice or ruti keeps sugar steadier.'],
      ['Move after meals', 'Even ten minutes of walking helps.'],
    ],
    caution: 'High sugar with vomiting, belly pain, fast breathing or drowsiness: go to hospital now.',
  },
  'g-iron': {
    hook: 'Tired, pale and short of breath on the stairs can simply be low iron.',
    why: 'Iron carries oxygen in the blood. Heavy bleeding and too little iron in food are the common reasons for running low. A cheap test, haemoglobin, shows it.',
    steps: [
      ['Test before you treat', 'Ask for haemoglobin, and the cause if it is low.'],
      ['Iron foods daily', 'Meat, fish, egg, dal, dark leaves and dried fruit.'],
      ['Lemon with the meal', 'Vitamin C helps the body take iron in. Tea and coffee block it, so drink them between meals.'],
      ['Finish the course', 'Tablets are often needed for about six months, long after you feel better.'],
    ],
    caution: 'Fainting, a racing heart at rest, or very heavy bleeding needs a doctor today.',
  },
  'g-sleep': {
    hook: 'A steady hour of waking does more for sleep than an early bedtime.',
    why: 'Most adults need seven to nine hours. Short nights raise blood pressure, hunger and worry, and they make every other problem feel larger.',
    steps: [
      ['Same time every morning', 'Also after a bad night. The body sets its clock from this.'],
      ['Tea and coffee before the afternoon', 'They stay in the body for six hours or more.'],
      ['Phone out of the bed', 'Charge it across the room for the last hour.'],
      ['Write the worry down', 'One line on paper, for tomorrow. Then lie down again.'],
      ['Not asleep? Get up', 'Sit somewhere dim until you are sleepy, then go back.'],
    ],
    caution: 'If it has lasted months, or you snore loudly and wake choking, see a doctor.',
  },
  'g-mind': {
    hook: 'Low mood and worry are health problems like any other, and they can be treated.',
    why: 'Everyone has hard days. When sadness or worry stays for weeks, or gets in the way of work, food and sleep, it is time to ask for help rather than to try harder.',
    steps: [
      ['Tell one person', 'Choose someone who listens. You do not need to have a reason.'],
      ['Do one small thing', 'A walk, a bath, a call. Mood often follows the action, not the other way round.'],
      ['Keep meals and mornings', 'They hold up a day that feels shapeless.'],
      ['See a doctor', 'Talking treatment and medicine both work, and often work best together.'],
    ],
    caution: 'If you think of harming yourself, tell someone now. Kaan Pete Roi, 09612-119911, listens. In an emergency call 999.',
  },
  'g-breathing': {
    hook: 'The smoke in the kitchen can be worse for the lungs than the air on the road.',
    why: 'Smoke from wood, leaves and dung, dust and cigarettes all narrow the airways. For someone with asthma they are the most common cause of a bad week.',
    steps: [
      ['Let the smoke out', 'Cook outdoors or by a window, with dry fuel. Use gas or electricity when you can.'],
      ['Use the preventer every day', 'If you were given one. It works only when it is taken on good days too.'],
      ['Know your triggers', 'Dust, cold air, incense, mosquito coils. Write down what came before an attack.'],
      ['Keep the reliever near you', 'In your bag, not in a cupboard.'],
    ],
    caution: 'If the reliever does not help, or you cannot finish a sentence, go to hospital now.',
  },
  'g-food': {
    hook: 'Half the plate vegetables and fruit. That one rule covers most of the rest.',
    why: 'Good food steadies energy, mood and sleep. The World Health Organization advises at least 400 grams of vegetables and fruit a day, and very little added sugar and salt.',
    steps: [
      ['Drink water first', 'A glass on waking and one with each meal. In the heat, more.'],
      ['Something green daily', 'Whatever leaf is cheapest in the bazaar this week.'],
      ['Protein in two meals', 'Egg, fish, dal, beans or meat.'],
      ['Sweet things on some days only', 'Soft drinks hold the most sugar of all.'],
    ],
  },
};

export default en;
