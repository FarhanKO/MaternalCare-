/**
 * Effect, causes and relief for the symptoms the app had before this library.
 *
 * Carried over word for word, except the relief for these, which was unsafe or
 * out of order: Reduced movement, Shortness of breath, Blurred vision, Severe headache, Abdominal pain, Contractions, Fever, Headache, Heartburn, Fever (child), Ear pain (child), Cough or cold (child), Diarrhoea (child).
 */
export const MOTHER_TEXT = {
  "Back ache": {
    "effect": "Common as the uterus grows and posture shifts.",
    "causes": [
      "Growing uterus shifting your centre of gravity",
      "Relaxin loosening pelvic ligaments",
      "Long periods standing or sitting",
      "Weakened abdominal support"
    ],
    "byStage": {
      "planning": [
        "Posture, lifting, or long periods sitting",
        "Period cramping felt in the lower back",
        "Weak core or back muscles",
        "An old injury flaring up"
      ],
      "new-mother": [
        "Carrying and feeding in awkward positions",
        "Abdominal muscles still knitting back together",
        "Relaxin keeps ligaments loose for months after birth",
        "A tender epidural or caesarean site"
      ],
      "parent": [
        "Lifting and carrying a growing child",
        "Hunching to feed, bathe or play",
        "Core muscles that never fully recovered",
        "Long periods on the floor or in low chairs"
      ]
    },
    "relief": [
      "Warm compress on the lower back for 15 minutes",
      "Sleep on your side with a pillow between the knees",
      "Short, frequent walks instead of long standing",
      "Flat supportive shoes; avoid heels"
    ]
  },
  "Nausea": {
    "effect": "Can reduce appetite — watch hydration and small frequent meals.",
    "causes": [
      "Pregnancy hormones (hCG and oestrogen)",
      "Empty stomach or long gaps between meals",
      "Strong smells",
      "Low blood sugar"
    ],
    "byStage": {
      "planning": [
        "A stomach bug or something you ate",
        "Anxiety or stress",
        "Low blood sugar after a long gap between meals",
        "Some fertility medicines and supplements",
        "Early pregnancy — worth a test if a period is late"
      ],
      "new-mother": [
        "Exhaustion and meals skipped around the baby",
        "Pain medication taken on an empty stomach",
        "Dehydration, which comes fast while breastfeeding",
        "A stomach bug"
      ],
      "parent": [
        "A stomach bug — young children bring them home",
        "Skipped meals or not drinking enough",
        "Anxiety or exhaustion",
        "Something you ate"
      ]
    },
    "relief": [
      "Small, dry snacks every 2 hours (crackers, toast)",
      "Ginger tea or a slice of fresh ginger",
      "Sip fluids between meals rather than with them",
      "Fresh air and avoid trigger smells"
    ]
  },
  "Vomiting": {
    "effect": "Raises dehydration risk; replace fluids and electrolytes.",
    "causes": [
      "Severe morning sickness",
      "Food intolerance or infection",
      "Reflux or an over-full stomach"
    ],
    "byStage": {
      "planning": [
        "Gut infection",
        "Food poisoning",
        "Migraine",
        "Early pregnancy — worth a test if a period is late"
      ],
      "new-mother": [
        "Gut infection",
        "Pain medication on an empty stomach",
        "Severe dehydration or exhaustion"
      ],
      "parent": [
        "Gut infection passed on by a child",
        "Food poisoning",
        "Migraine"
      ]
    },
    "relief": [
      "Rehydrate with small sips every 10 minutes",
      "Oral rehydration salts if repeated",
      "Rest upright after eating"
    ]
  },
  "Headache": {
    "effect": "Often dehydration or fatigue — persistent ones need review.",
    "causes": [
      "Dehydration",
      "Poor sleep or skipped meals",
      "Caffeine change",
      "Tension in neck and shoulders"
    ],
    "byStage": {
      "planning": [
        "Dehydration",
        "Poor sleep or skipped meals",
        "A change in caffeine",
        "The hormonal shift around your period",
        "Tension in the neck and shoulders"
      ],
      "new-mother": [
        "Broken sleep",
        "Dehydration, especially while feeding",
        "A change in caffeine",
        "Rarely, a headache after a spinal or epidural — tell your midwife if it is worse sitting up"
      ],
      "parent": [
        "Dehydration",
        "Broken sleep",
        "Skipped meals",
        "Tension from carrying and lifting"
      ]
    },
    "relief": [
      "Drink 500 ml of water now",
      "Rest in a dark, quiet room",
      "Cool compress on the forehead",
      "Paracetamol is generally considered safe — confirm with your doctor",
      "If you are past 20 weeks or gave birth recently and it does not go, have your blood pressure checked today"
    ]
  },
  "Dizziness": {
    "effect": "May signal low blood pressure, low iron or low fluids.",
    "causes": [
      "Blood pressure drops as vessels relax",
      "Standing up too quickly",
      "Low iron (anaemia)",
      "Low blood sugar or dehydration"
    ],
    "byStage": {
      "planning": [
        "Low iron, which heavy periods make common",
        "Standing up too quickly",
        "Low blood sugar or dehydration",
        "An inner-ear problem"
      ],
      "new-mother": [
        "Blood loss at birth leaving iron low",
        "Standing up too quickly",
        "Not eating or drinking enough while feeding",
        "Sheer exhaustion"
      ],
      "parent": [
        "Low iron (anaemia)",
        "Standing up too quickly",
        "Low blood sugar or dehydration"
      ]
    },
    "relief": [
      "Stand up slowly, sit if the room spins",
      "Eat something small with iron and protein",
      "Never stand still for long — keep moving gently"
    ]
  },
  "Swelling": {
    "effect": "Mild ankle swelling is normal; sudden face/hand swelling is not.",
    "causes": [
      "Extra fluid volume in pregnancy",
      "Pressure from the uterus slowing return flow",
      "Heat or long standing",
      "High salt intake"
    ],
    "byStage": {
      "planning": [
        "Heat, or long periods standing",
        "A lot of salt",
        "Fluid retention before a period",
        "Rarely, a circulation or thyroid problem"
      ],
      "new-mother": [
        "Fluid given during labour, which takes a week or two to clear",
        "Long stretches sitting while feeding",
        "Heat",
        "Sudden face or hand swelling still matters — pre-eclampsia can begin after birth"
      ],
      "parent": [
        "Heat or long periods standing",
        "A lot of salt",
        "Rarely, a circulation, kidney or thyroid problem"
      ]
    },
    "relief": [
      "Elevate feet above hip level for 20 minutes",
      "Left-side lying improves circulation",
      "Reduce added salt; keep drinking water",
      "Compression stockings if standing a lot"
    ]
  },
  "Heartburn": {
    "effect": "Very common in the second and third trimester.",
    "causes": [
      "Progesterone relaxing the valve at the top of the stomach",
      "Uterus pressing upward on the stomach",
      "Large, spicy or fatty meals",
      "Lying down soon after eating"
    ],
    "byStage": {
      "planning": [
        "Large, spicy or fatty meals",
        "Lying down soon after eating",
        "Caffeine, alcohol or smoking",
        "Reflux that has nothing to do with pregnancy"
      ],
      "new-mother": [
        "Meals eaten fast and late, around the baby",
        "Lying down soon after eating",
        "Stress"
      ],
      "parent": [
        "Large, spicy or fatty meals",
        "Eating late or lying down afterwards",
        "Caffeine or stress"
      ]
    },
    "relief": [
      "Smaller meals, more often",
      "Stay upright for 1 hour after eating",
      "Raise the head of your bed slightly",
      "Avoid spicy, fried and citrus foods late in the day",
      "Pain under the ribs after 20 weeks that medicine does not ease is not heartburn until your blood pressure has been checked"
    ]
  },
  "Cramps": {
    "effect": "Often linked to dehydration or low magnesium.",
    "causes": [
      "Dehydration",
      "Low magnesium or calcium",
      "Extra weight on leg muscles",
      "Poor circulation at night"
    ],
    "byStage": {
      "planning": [
        "Dehydration",
        "Low magnesium or calcium",
        "Exercise",
        "Period cramps, if they are low in the abdomen"
      ],
      "new-mother": [
        "Dehydration, which breastfeeding accelerates",
        "Low magnesium or calcium",
        "Afterpains as the uterus contracts back — these settle within a fortnight"
      ],
      "parent": [
        "Dehydration",
        "Low magnesium or calcium",
        "Standing or carrying for long stretches"
      ]
    },
    "relief": [
      "Flex the foot upward and massage the calf",
      "Drink water — dehydration is the usual trigger",
      "Gentle calf stretches before bed"
    ]
  },
  "Fatigue": {
    "effect": "Rest is protective — persistent fatigue may mean low iron.",
    "causes": [
      "Energy going into building the placenta and baby",
      "Low iron (anaemia)",
      "Broken sleep",
      "Dehydration"
    ],
    "byStage": {
      "planning": [
        "Low iron, which heavy periods make common",
        "Poor sleep",
        "Thyroid problems",
        "Stress — and trying to conceive is its own kind"
      ],
      "new-mother": [
        "Broken sleep, which is the usual answer",
        "Blood loss at birth leaving iron low",
        "Feeding through the night",
        "Low mood, which often shows as exhaustion first"
      ],
      "parent": [
        "Broken nights and early mornings",
        "Low iron",
        "Thyroid problems",
        "Doing too much without a break"
      ]
    },
    "relief": [
      "Short 20-minute rests rather than long naps",
      "Iron-rich foods with vitamin C to absorb them",
      "Ask about an iron check if it persists"
    ]
  },
  "Poor sleep": {
    "effect": "Sleep debt raises stress hormones and blood pressure.",
    "causes": [
      "Discomfort finding a position",
      "Night-time bathroom trips",
      "Anxiety or racing thoughts",
      "Heartburn or leg cramps"
    ],
    "byStage": {
      "planning": [
        "Anxiety or racing thoughts",
        "Caffeine late in the day",
        "Screens before bed",
        "Temperature changes across your cycle"
      ],
      "new-mother": [
        "A baby who wakes to feed — the usual cause",
        "Staying alert for the baby even when they sleep",
        "Anxiety",
        "Discomfort while healing"
      ],
      "parent": [
        "A child who wakes in the night",
        "Anxiety or racing thoughts",
        "Caffeine late in the day"
      ]
    },
    "relief": [
      "Pillow between knees, left-side lying",
      "Stop fluids 1 hour before bed (not earlier)",
      "Wind-down routine without screens"
    ]
  },
  "Constipation": {
    "effect": "Improves with fluids and fibre.",
    "causes": [
      "Progesterone slowing the gut",
      "Iron supplements",
      "Not enough fibre or fluid"
    ],
    "byStage": {
      "planning": [
        "Not enough fibre or fluid",
        "Iron supplements",
        "Not moving much"
      ],
      "new-mother": [
        "Dreading the first bowel movement after birth — very common",
        "Iron supplements",
        "Pain medication, codeine especially",
        "Meals and water missed while busy"
      ],
      "parent": [
        "Not enough fibre or fluid",
        "Iron supplements",
        "Ignoring the urge while busy with a child"
      ]
    },
    "relief": [
      "More water — this matters most",
      "Fibre: oats, pears, prunes, beans",
      "Gentle daily walking"
    ]
  },
  "Shortness of breath": {
    "effect": "Needs review — especially if sudden or at rest.",
    "causes": [
      "Uterus pressing on the diaphragm",
      "Increased oxygen demand",
      "Anaemia",
      "Rarely: clot or heart strain — which is why it is checked"
    ],
    "byStage": {
      "planning": [
        "Anaemia",
        "Asthma or a chest infection",
        "Anxiety or panic",
        "Rarely a clot or heart problem — which is why it is checked"
      ],
      "new-mother": [
        "Anaemia after blood loss at birth",
        "A clot — the risk is at its highest in the six weeks after birth, which is why this is urgent",
        "Chest infection",
        "Anxiety"
      ],
      "parent": [
        "Anaemia",
        "Asthma or a chest infection",
        "Anxiety",
        "Rarely a clot or heart problem"
      ]
    },
    "relief": [
      "If it is sudden, at rest, or with chest pain — go to hospital now",
      "Sit upright and keep someone with you",
      "If it comes only with effort and settles with rest, have it checked today"
    ]
  },
  "Blurred vision": {
    "effect": "A recognised pre-eclampsia warning sign.",
    "causes": [
      "Raised blood pressure / pre-eclampsia",
      "Fluid changes affecting the eye",
      "Low blood sugar"
    ],
    "byStage": {
      "planning": [
        "Migraine aura",
        "Low blood sugar",
        "An eye problem that needs testing",
        "Raised blood pressure"
      ],
      "new-mother": [
        "Raised blood pressure — pre-eclampsia can begin or worsen after birth",
        "Migraine",
        "Exhaustion",
        "Low blood sugar"
      ],
      "parent": [
        "Migraine aura",
        "Low blood sugar",
        "Raised blood pressure",
        "An eye problem that needs testing"
      ]
    },
    "relief": [
      "Contact your doctor or maternity unit now",
      "Have your blood pressure checked today",
      "Do not drive while vision is affected"
    ]
  },
  "Severe headache": {
    "effect": "With swelling or vision changes, this needs urgent review.",
    "causes": [
      "Raised blood pressure / pre-eclampsia",
      "Severe dehydration",
      "Migraine"
    ],
    "byStage": {
      "planning": [
        "Migraine",
        "Raised blood pressure",
        "Severe dehydration"
      ],
      "new-mother": [
        "Raised blood pressure — pre-eclampsia after birth is real and easily missed",
        "A headache after a spinal or epidural, typically worse sitting up",
        "Severe dehydration",
        "Migraine"
      ],
      "parent": [
        "Migraine",
        "Raised blood pressure",
        "Severe dehydration"
      ]
    },
    "relief": [
      "Have your blood pressure checked today — with vision changes, vomiting or pain under the ribs, go to hospital now",
      "Sudden and the worst of your life means go now, at any stage",
      "Rest in a dark room while you arrange it"
    ]
  },
  "Bleeding": {
    "effect": "Any bleeding in pregnancy should be assessed promptly.",
    "causes": [
      "Placental causes",
      "Cervical irritation",
      "Infection"
    ],
    "byStage": {
      "planning": [
        "A heavy or irregular period",
        "Spotting around ovulation",
        "Infection",
        "Early pregnancy loss — worth a test and a review"
      ],
      "new-mother": [
        "Normal lochia, which fades over the weeks after birth",
        "Bleeding that turns heavy again or smells offensive — infection, or placenta left behind",
        "Periods returning"
      ],
      "parent": [
        "Heavy or irregular periods",
        "Infection",
        "Bleeding related to contraception",
        "Anything unexplained needs review"
      ]
    },
    "relief": [
      "Contact your maternity unit now — do not wait",
      "Note how much and what colour to tell them",
      "Avoid intercourse until reviewed"
    ]
  },
  "Reduced movement": {
    "effect": "Reduced fetal movement always warrants same-day review.",
    "causes": [
      "Baby sleeping cycle (usually 20–40 min)",
      "Your position or activity masking movement",
      "Reduced placental function — which is why it is checked"
    ],
    "byStage": {
      "planning": [
        "This one is about a baby moving in the womb. If you are not pregnant, describe what you have noticed to your doctor instead — it will mean something different."
      ],
      "new-mother": [
        "A baby who is moving less, feeding less or harder to wake is a danger sign — log it under your baby’s symptoms so the guidance is about them, and seek care today."
      ],
      "parent": [
        "A child who is moving less or is harder to rouse needs seeing today — log it under their symptoms so the guidance is about them."
      ]
    },
    "relief": [
      "Contact your maternity unit now, at any hour — do not wait until tomorrow",
      "There is no safe number of kicks; a change from your baby’s own pattern is what matters",
      "Do not wait to finish a count, or rely on a cold drink or a home heartbeat device"
    ]
  },
  "Fever": {
    "effect": "Infection can affect both mother and baby.",
    "causes": [
      "Infection (urine, chest, viral)",
      "Dehydration"
    ],
    "byStage": {
      "planning": [
        "Infection — urine, chest or viral",
        "Dehydration"
      ],
      "new-mother": [
        "Infection of the womb, a wound, a breast or the urine — all common after birth and all needing same-day review",
        "Mastitis, if a breast is red, hot and painful",
        "A viral infection"
      ],
      "parent": [
        "A viral infection, often brought home by a child",
        "Urine or chest infection",
        "Mastitis, if you are still breastfeeding"
      ]
    },
    "relief": [
      "Take your temperature and note it",
      "Contact your care team the same day if 38 °C (100.4 °F) or above",
      "Fluids and paracetamol only: no ibuprofen, diclofenac or aspirin, because it could be dengue",
      "With a rash, stiff neck, fast breathing or belly pain — go to hospital now"
    ]
  },
  "Abdominal pain": {
    "effect": "Persistent or sharp pain needs clinical assessment.",
    "causes": [
      "Round ligament stretching (usually brief)",
      "Braxton Hicks tightening",
      "Urine infection",
      "Rarely placental problems"
    ],
    "byStage": {
      "planning": [
        "Period pain",
        "Ovulation pain",
        "Urine infection",
        "Bowel causes",
        "Ectopic pregnancy — urgent if a period is late"
      ],
      "new-mother": [
        "Afterpains as the uterus contracts back down",
        "Infection of a wound or the womb",
        "Constipation",
        "Anything severe, or with a fever, needs same-day review"
      ],
      "parent": [
        "Period pain",
        "Urine infection",
        "Bowel causes",
        "Anything severe or persistent needs review"
      ]
    },
    "relief": [
      "If constant, severe, or with bleeding or faintness — go to hospital now",
      "Take no painkiller other than paracetamol before you are seen",
      "Rest and change position while you arrange a check"
    ]
  },
  "Contractions": {
    "effect": "Regular tightening before 37 weeks needs urgent review.",
    "causes": [
      "Braxton Hicks practice contractions",
      "Dehydration can trigger them",
      "Preterm labour — which is why timing matters"
    ],
    "byStage": {
      "planning": [
        "Period cramps can feel like tightening. If you are not pregnant, describe the pattern to your doctor rather than timing it as labour."
      ],
      "new-mother": [
        "Afterpains — the uterus contracting back down, strongest while feeding, easing within a fortnight."
      ],
      "parent": [
        "Tightening in the abdomen means something else once pregnancy is behind you. Describe it to your doctor."
      ]
    },
    "relief": [
      "Under 37 weeks and regular — go to hospital now",
      "From 37 weeks, go when they come every 5 minutes, or at once with bleeding, waters breaking or fewer movements",
      "Drink water and rest — Braxton Hicks usually settle"
    ]
  },
  "Anxiety": {
    "effect": "Maternal stress affects sleep, blood pressure and appetite.",
    "causes": [
      "Normal worry about birth and baby",
      "Sleep deprivation",
      "Hormonal shifts",
      "Life or financial pressure"
    ],
    "byStage": {
      "planning": [
        "The strain of trying to conceive, which is its own kind of pressure",
        "Sleep deprivation",
        "Life or financial pressure",
        "An anxiety condition that predates all of this"
      ],
      "new-mother": [
        "Broken sleep",
        "The weight of being responsible for a newborn",
        "Hormonal shifts after birth",
        "Postnatal anxiety — common, and treatable"
      ],
      "parent": [
        "Sleep deprivation",
        "Work, life or financial pressure",
        "Worry about a child",
        "An anxiety condition that deserves support"
      ]
    },
    "relief": [
      "Slow breathing: 4 in, 6 out, for 2 minutes",
      "Name it to someone you trust today",
      "Gentle movement outdoors",
      "Ask your doctor about perinatal mental health support"
    ]
  },
  "Low mood": {
    "effect": "Persistent low mood deserves support — please tell your doctor.",
    "causes": [
      "Hormonal changes",
      "Exhaustion",
      "Isolation or lack of support",
      "Antenatal depression — common and treatable"
    ],
    "byStage": {
      "planning": [
        "Disappointment month after month",
        "Hormonal changes",
        "Isolation",
        "Depression, which is common and treatable"
      ],
      "new-mother": [
        "Baby blues in the first fortnight — very common, and usually passing",
        "Postnatal depression, if it lasts beyond two weeks — common, and treatable",
        "Exhaustion",
        "Isolation or lack of support"
      ],
      "parent": [
        "Exhaustion",
        "Isolation",
        "Life or financial pressure",
        "Depression, which is common and treatable"
      ]
    },
    "relief": [
      "Tell your doctor — this is a routine, supported conversation",
      "Daylight and gentle activity each day",
      "Stay connected; do not carry it alone"
    ]
  }
};

export const CHILD_TEXT = {
  "Not feeding": {
    "effect": "A child who will not feed at all needs to be seen the same day.",
    "causes": [
      "Infection anywhere in the body",
      "Blocked nose making sucking impossible",
      "Mouth thrush or ulcers making feeding painful",
      "Serious illness — which is why this is never watched at home"
    ],
    "relief": [
      "Go to a clinic or hospital today — do not wait for morning",
      "Offer small amounts by spoon or cup on the way",
      "Take a note of when the last full feed was"
    ]
  },
  "Vomiting everything": {
    "effect": "Nothing staying down means fluids are not going in at all.",
    "causes": [
      "Gut infection",
      "Pyloric stenosis in a young baby (forceful, after every feed)",
      "A more general infection making the child sick"
    ],
    "relief": [
      "Seek care today — dehydration in a small child moves fast",
      "Offer oral rehydration solution in teaspoons on the way",
      "Note how many times and whether the vomit is green or bloody"
    ]
  },
  "Convulsions": {
    "effect": "A fit in a child always needs emergency assessment.",
    "causes": [
      "High fever (febrile convulsion)",
      "Infection of the brain lining",
      "Low blood sugar or low calcium",
      "Epilepsy"
    ],
    "relief": [
      "Emergency care now — call for transport",
      "Lay the child on their side, nothing in the mouth",
      "Time how long it lasts; that is the first thing you will be asked"
    ]
  },
  "Unusually sleepy": {
    "effect": "Being hard to rouse is a danger sign at any age.",
    "causes": [
      "Serious infection",
      "Dehydration",
      "Low blood sugar",
      "Anything that would make an adult confused rather than sleepy"
    ],
    "relief": [
      "Go to hospital now",
      "Keep the child warm and on their side while you travel",
      "Do not wait to see whether they perk up"
    ]
  },
  "Fast or difficult breathing": {
    "effect": "Ribs drawing in or grunting means the effort of breathing is too high.",
    "causes": [
      "Pneumonia",
      "Bronchiolitis (common under one year)",
      "Asthma in an older child",
      "Something inhaled"
    ],
    "relief": [
      "Go for care now — count the breaths in a minute and take the number with you",
      "Keep the child upright rather than lying flat",
      "Loosen tight clothing around the chest"
    ]
  },
  "Fever": {
    "effect": "Usually infection. In the first three months it is treated as an emergency.",
    "causes": [
      "Viral infection — the commonest cause by far",
      "Ear, chest or urine infection",
      "Reaction in the day or two after a vaccination",
      "Being overwrapped in hot weather"
    ],
    "relief": [
      "Measure it rather than guessing, and write the number down",
      "Offer feeds or fluids more often than usual",
      "Remove a layer of clothing; do not sponge with cold water",
      "Paracetamol at the weight-based dose if uncomfortable, and only over two months old",
      "No ibuprofen or aspirin while dengue is possible"
    ],
    "young": "Under three months a fever is investigated in hospital, not managed at home. Go today."
  },
  "Diarrhoea": {
    "effect": "The risk is fluid loss, not the stools themselves.",
    "causes": [
      "Viral gut infection (rotavirus)",
      "Contaminated water or food",
      "Antibiotics",
      "A new food"
    ],
    "relief": [
      "Oral rehydration solution after every loose stool — this is the treatment",
      "Keep breastfeeding; it does not make diarrhoea worse",
      "Zinc for 10 to 14 days shortens it — ask at the pharmacy",
      "No medicine to stop diarrhoea in a child",
      "Blood in the stool, or no wet nappy for 6 hours, means go now"
    ],
    "young": "In a baby under six months, diarrhoea dehydrates quickly. Have them seen today."
  },
  "Vomiting": {
    "effect": "Small posseting after feeds is normal; repeated vomiting is not.",
    "causes": [
      "Reflux — very common and usually harmless if weight is climbing",
      "Overfeeding or feeding too fast",
      "Gut infection",
      "Coughing hard enough to bring a feed up"
    ],
    "relief": [
      "Smaller feeds, more often, with a pause to wind halfway",
      "Hold upright for 20 minutes after a feed",
      "Watch wet nappies — that is the real measure of whether fluids are going in"
    ]
  },
  "Fewer wet nappies": {
    "effect": "The clearest sign of dehydration a parent can see at home.",
    "causes": [
      "Not enough fluid going in",
      "Losing fluid through vomiting, diarrhoea or fever",
      "Poor feeding"
    ],
    "relief": [
      "Offer fluids now and seek care today",
      "Fewer than four wet nappies in 24 hours in a baby needs review",
      "Look also for a sunken soft spot, no tears, and a dry mouth"
    ]
  },
  "Jaundice": {
    "effect": "Common in the first week; the timing is what matters.",
    "causes": [
      "Normal newborn jaundice, peaking around day 3–5",
      "Breast-milk jaundice, which lingers harmlessly",
      "Blood group incompatibility",
      "Liver or thyroid problems if it persists past two weeks"
    ],
    "relief": [
      "Feed often — clearing it depends on feeding, not on sunlight",
      "Press gently on the nose or chest in daylight to judge the colour",
      "Yellow palms and soles, or a sleepy baby who will not feed, means go now"
    ],
    "young": "Jaundice in the first day of life, or lasting past two weeks, needs a bilirubin test."
  },
  "Persistent crying": {
    "effect": "Exhausting, and usually colic — but a change in the cry matters.",
    "causes": [
      "Colic, peaking around six weeks and easing by four months",
      "Hunger or a wet nappy",
      "Reflux",
      "A hair wrapped around a finger or toe — always worth checking"
    ],
    "relief": [
      "Hold skin to skin, or carry in a sling — motion and warmth settle most babies",
      "White noise, or a warm bath",
      "Hand the baby to someone else and step outside for five minutes; that is allowed",
      "A weak, high-pitched or moaning cry is different from colic — have it checked"
    ]
  },
  "Cough or cold": {
    "effect": "Usually viral. Watch the breathing, not the cough.",
    "causes": [
      "Common cold — small children get eight to ten a year",
      "Bronchiolitis under one year",
      "Post-nasal drip"
    ],
    "relief": [
      "Saline drops and a gentle nasal aspirator before feeds",
      "Feeds smaller and more often while the nose is blocked",
      "Flat on the back to sleep, with no pillow and no raised mattress",
      "No cough medicine under six years — it does not help and can harm"
    ]
  },
  "Rash": {
    "effect": "Most childhood rashes are viral. One test tells the dangerous ones apart.",
    "causes": [
      "Viral rash following a fever",
      "Heat rash",
      "Eczema",
      "Allergic reaction"
    ],
    "relief": [
      "Press a clear glass to the rash: if it does not fade, go to hospital now",
      "Keep the skin cool and loosely dressed",
      "Unscented emollient for dry, itchy patches",
      "A rash with fever and a stiff neck or drowsiness is an emergency"
    ]
  },
  "Nappy rash": {
    "effect": "Skin irritation from moisture — nearly always settles with air and barrier cream.",
    "causes": [
      "A nappy left wet or soiled too long",
      "Diarrhoea",
      "Thrush, if the rash is beefy red with satellite spots",
      "Reaction to wipes"
    ],
    "relief": [
      "Nappy-free time on a towel, as much as you can manage",
      "Thick barrier cream at every change",
      "Plain water and cotton rather than scented wipes",
      "If it is bright red with spots at the edges, ask about an antifungal cream"
    ]
  },
  "Constipation": {
    "effect": "Hard, painful stools. Breastfed babies can go days between soft stools — that is not constipation.",
    "causes": [
      "Formula made too strong",
      "Not enough fluid, especially in hot weather",
      "Starting solids",
      "Holding on after one painful stool"
    ],
    "relief": [
      "Check the formula scoop measure is level, not heaped",
      "Extra water between feeds once over six months",
      "Bicycle the legs and massage the tummy clockwise",
      "Pears, prunes and apricots once on solids"
    ]
  },
  "Poor weight gain": {
    "effect": "The growth chart, not one weighing, is what answers this.",
    "causes": [
      "Feeding difficulty or poor attachment",
      "Not enough feeds in 24 hours",
      "Reflux losing much of each feed",
      "An underlying illness"
    ],
    "relief": [
      "Bring the growth chart to the clinic — a trend is readable, a single point is not",
      "Ask for a feeding assessment; most causes are fixable",
      "Count feeds and wet nappies for two days before the appointment"
    ]
  },
  "Ear pain": {
    "effect": "Common after a cold. Discharge means the drum has perforated.",
    "causes": [
      "Middle ear infection after a cold",
      "Fluid behind the drum",
      "Teething pain referred to the ear"
    ],
    "relief": [
      "Paracetamol at the weight-based dose for the pain, if over two months old",
      "Upright on your lap while awake",
      "Nothing in the ear canal — no oil, no cotton buds",
      "Discharge, or pain lasting over two days, needs review",
      "Swelling behind the ear means go to hospital now"
    ]
  },
  "Teething": {
    "effect": "Sore gums and dribbling. Teething does not cause fever or diarrhoea.",
    "causes": [
      "Teeth coming through, usually from around six months"
    ],
    "relief": [
      "A chilled — not frozen — teething ring",
      "Clean finger to rub the gum firmly",
      "Wipe the chin often to stop a dribble rash",
      "If there is a fever, look for another cause; do not put it down to teeth"
    ]
  },
  "Cord infection": {
    "effect": "Redness spreading onto the belly around the cord is a newborn emergency.",
    "causes": [
      "Infection at the cord stump",
      "Something applied to the stump"
    ],
    "relief": [
      "Go today — cord infection in a newborn becomes bloodstream infection quickly",
      "Keep the stump clean, dry, and outside the nappy",
      "Nothing applied to it: no oil, ash, powder or herb"
    ]
  },
  "Poor sleep": {
    "effect": "Wearing on the whole household, and usually developmental rather than medical.",
    "causes": [
      "Normal night waking — most babies still wake at a year",
      "A developmental leap or new skill",
      "Hunger, teething or a blocked nose",
      "Too much daytime sleep too late"
    ],
    "relief": [
      "Same short routine every night — the order matters more than the length",
      "Dark, cool room; light in the morning",
      "Share the nights if there is anyone to share them with",
      "Snoring with pauses in breathing is worth mentioning to a doctor"
    ]
  }
};
