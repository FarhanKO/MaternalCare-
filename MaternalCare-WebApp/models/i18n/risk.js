/**
 * Bangla for the risk assessment.
 *
 * The assessment is composed as sentences on the server, so its translation
 * has to live here rather than in the client's dictionary. Each factor is
 * keyed by a stable id and a band, and the numbers are interpolated at the end
 * — never assembled by concatenation, because "১২৪/৮২ mmHg — স্বাভাবিক" and
 * "normal range — 124/82 mmHg" do not share a word order.
 *
 * Clinical units stay in Latin script and English abbreviation (mmHg, mg/dL,
 * °C). That is what is printed on every meter, strip and chart a Bangladeshi
 * mother will hold, and transliterating them would make the number on the
 * screen stop matching the number in her hand.
 *
 * Not reviewed by a clinician. The interface says so where a mother can see it.
 */

/** Risk bands, as the app names them. */
const LEVELS = {
  en: { low: 'Low Risk', medium: 'Medium Risk', high: 'High Risk', unknown: 'Not enough readings yet' },
  bn: { low: 'কম ঝুঁকি', medium: 'মাঝারি ঝুঁকি', high: 'বেশি ঝুঁকি', unknown: 'এখনও যথেষ্ট মাপ নেই' },
};

/** What each factor is called. */
const NAMES = {
  en: {
    age: 'Maternal age',
    bp: 'Blood pressure',
    sugar: 'Blood glucose',
    temp: 'Body temperature',
    heart: 'Pulse',
    fetal: 'Baby’s heartbeat',
    week: 'Gestational stage',
    prev_preeclampsia: 'Previous pre-eclampsia',
    prev_gdm: 'Previous gestational diabetes',
    prev_preterm: 'Previous preterm birth',
    prev_csection: 'Previous caesarean',
    prev_stillbirth: 'Previous stillbirth',
    multiples: 'Multiple pregnancy',
    many_births: 'Many previous pregnancies',
    rh: 'Rh-negative blood group',
    signs: 'What you have logged',
  },
  bn: {
    age: 'মায়ের বয়স',
    bp: 'রক্তচাপ',
    sugar: 'রক্তে চিনির মাত্রা',
    temp: 'শরীরের তাপমাত্রা',
    heart: 'নাড়ির গতি',
    fetal: 'শিশুর হৃদস্পন্দন',
    week: 'গর্ভাবস্থার পর্যায়',
    prev_preeclampsia: 'আগের প্রি-এক্লাম্পসিয়া',
    prev_gdm: 'আগের গর্ভকালীন ডায়াবেটিস',
    prev_preterm: 'আগের অকাল প্রসব',
    prev_csection: 'আগের সিজার',
    prev_stillbirth: 'আগে মৃত সন্তান প্রসব',
    multiples: 'একাধিক সন্তানের গর্ভধারণ',
    many_births: 'আগে অনেকবার গর্ভধারণ',
    rh: 'আরএইচ নেগেটিভ রক্তের গ্রুপ',
    signs: 'আপনি যা লিখেছেন',
  },
};

/** The sentence under each factor, by id and band. */
const DETAILS = {
  en: {
    'age.missing': 'Your age is not on your record — add it so it can be counted',
    'age.child': '{age} years — a pregnancy this early needs specialist care throughout',
    'age.low': '{age} years — adolescent pregnancy needs closer follow-up',
    'age.high': '{age} years — advanced maternal age raises monitoring needs',
    'age.very_high': '{age} years — from 40 the pregnancy is watched more closely',
    'age.ok': '{age} years — within the lower-risk range',
    'bp.missing': 'No blood pressure in the last two months — this is the most useful reading to add',
    'bp.crisis': '{value} mmHg — dangerously high',
    'bp.high': '{value} mmHg — hypertensive range',
    'bp.raised': '{value} mmHg — elevated, monitor daily',
    'bp.very_low': '{value} mmHg — dangerously low',
    'bp.low': '{value} mmHg — low, needs a check',
    'bp.lowish': '{value} mmHg — on the low side',
    'bp.ok': '{value} mmHg — normal range',
    'sugar.missing': 'No glucose reading in the last month',
    'sugar.very_low': '{value} mg/dL — dangerously low',
    'sugar.low': '{value} mg/dL — low',
    'sugar.crisis': '{value} mg/dL — dangerously high',
    'sugar.very_high': '{value} mg/dL — very high',
    'sugar.high': '{value} mg/dL — diabetic range, needs medical review',
    'sugar.raised': '{value} mg/dL — above the fasting target',
    'sugar.ok': '{value} mg/dL — within target',
    'temp.very_low': '{value} °C — dangerously low',
    'temp.low': '{value} °C — low; a serious infection can do this',
    'temp.high_fever': '{value} °C — very high fever',
    'temp.fever': '{value} °C — fever, possible infection',
    'temp.raised': '{value} °C — slightly raised',
    'temp.ok': '{value} °C — normal',
    'heart.very_low': '{value} bpm — dangerously slow',
    'heart.low': '{value} bpm — slow',
    'heart.very_high': '{value} bpm — dangerously fast',
    'heart.high': '{value} bpm — fast',
    'heart.raised': '{value} bpm — a little fast',
    'heart.ok': '{value} bpm — normal',
    'fetal.very_low': '{value} bpm — too slow',
    'fetal.very_high': '{value} bpm — too fast',
    'fetal.high': '{value} bpm — fast',
    'fetal.ok': '{value} bpm — normal',
    'week.missing': 'Your last period date is not on your record, so the week is not known',
    'week.post': 'Week {week} — well past the due date',
    'week.late': 'Week {week} — past the due date, checks are closer together',
    'week.term': 'Week {week} — full term, delivery preparation stage',
    'week.third': 'Week {week} — third trimester, increased monitoring',
    'week.ok': 'Week {week} — routine monitoring stage',
    'prev_preeclampsia.noted': 'On your history — raises the chance of it recurring; low-dose aspirin is usually offered',
    'prev_gdm.noted': 'On your history — tends to recur; an early glucose test is usual',
    'prev_preterm.noted': 'On your history — cervical checks are offered on this alone',
    'prev_csection.noted': 'On your history — plan the birth in a hospital that can operate',
    'prev_stillbirth.noted': 'On your history — ask for specialist care and extra checks',
    'multiples.twins': 'Twins — closer monitoring, higher energy and iron needs',
    'multiples.triplets': 'Triplets or more — specialist monitoring throughout',
    'many_births.noted': '{n} before this one — bleeding after the birth is more likely, so give birth in a hospital',
    'rh.noted': 'Ask about the anti-D injection at 28 weeks, and after any bleed or fall',
    'signs.emergency': '{name} — needs a hospital now',
    'signs.today': '{name} — needs a clinician today',
    'signs.check': '{name} — not recognised, so it should be shown to someone',
    'signs.soon': '{name} — show a health worker this week',
  },
  bn: {
    'age.missing': 'আপনার বয়স রেকর্ডে নেই — হিসাবে ধরার জন্য যোগ করুন',
    'age.child': '{age} বছর — এত কম বয়সে গর্ভধারণে পুরো সময় বিশেষজ্ঞের যত্ন দরকার',
    'age.low': '{age} বছর — কম বয়সে গর্ভধারণে আরও কাছ থেকে দেখা দরকার',
    'age.high': '{age} বছর — বেশি বয়সে গর্ভধারণে বাড়তি নজর রাখা দরকার',
    'age.very_high': '{age} বছর — ৪০ থেকে গর্ভাবস্থায় আরও বেশি নজর রাখা হয়',
    'age.ok': '{age} বছর — কম ঝুঁকির বয়সসীমার মধ্যে',
    'bp.missing': 'গত দুই মাসে রক্তচাপ মাপা হয়নি — এই মাপটিই সবচেয়ে কাজে লাগবে',
    'bp.crisis': '{value} mmHg — বিপজ্জনক রকমের বেশি',
    'bp.high': '{value} mmHg — উচ্চ রক্তচাপের মাত্রা',
    'bp.raised': '{value} mmHg — একটু বেশি, প্রতিদিন মেপে দেখুন',
    'bp.very_low': '{value} mmHg — বিপজ্জনক রকমের কম',
    'bp.low': '{value} mmHg — কম, দেখানো দরকার',
    'bp.lowish': '{value} mmHg — কমের দিকে',
    'bp.ok': '{value} mmHg — স্বাভাবিক',
    'sugar.missing': 'গত এক মাসে গ্লুকোজ মাপা হয়নি',
    'sugar.very_low': '{value} mg/dL — বিপজ্জনক রকমের কম',
    'sugar.low': '{value} mg/dL — কম',
    'sugar.crisis': '{value} mg/dL — বিপজ্জনক রকমের বেশি',
    'sugar.very_high': '{value} mg/dL — খুব বেশি',
    'sugar.high': '{value} mg/dL — ডায়াবেটিসের মাত্রা, ডাক্তার দেখানো দরকার',
    'sugar.raised': '{value} mg/dL — খালি পেটের লক্ষ্যমাত্রার চেয়ে বেশি',
    'sugar.ok': '{value} mg/dL — লক্ষ্যমাত্রার মধ্যে',
    'temp.very_low': '{value} °C — বিপজ্জনক রকমের কম',
    'temp.low': '{value} °C — কম; গুরুতর সংক্রমণে এমন হতে পারে',
    'temp.high_fever': '{value} °C — খুব বেশি জ্বর',
    'temp.fever': '{value} °C — জ্বর, সংক্রমণ হতে পারে',
    'temp.raised': '{value} °C — সামান্য বেশি',
    'temp.ok': '{value} °C — স্বাভাবিক',
    'heart.very_low': '{value} bpm — বিপজ্জনক রকমের ধীর',
    'heart.low': '{value} bpm — ধীর',
    'heart.very_high': '{value} bpm — বিপজ্জনক রকমের দ্রুত',
    'heart.high': '{value} bpm — দ্রুত',
    'heart.raised': '{value} bpm — একটু দ্রুত',
    'heart.ok': '{value} bpm — স্বাভাবিক',
    'fetal.very_low': '{value} bpm — খুব ধীর',
    'fetal.very_high': '{value} bpm — খুব দ্রুত',
    'fetal.high': '{value} bpm — দ্রুত',
    'fetal.ok': '{value} bpm — স্বাভাবিক',
    'week.missing': 'শেষ মাসিকের তারিখ রেকর্ডে নেই, তাই কত সপ্তাহ তা জানা যায়নি',
    'week.post': '{week} সপ্তাহ — নির্ধারিত তারিখ অনেক আগে পেরিয়েছে',
    'week.late': '{week} সপ্তাহ — নির্ধারিত তারিখ পেরিয়েছে, ঘন ঘন পরীক্ষা দরকার',
    'week.term': '{week} সপ্তাহ — পূর্ণ মেয়াদ, প্রসবের প্রস্তুতির সময়',
    'week.third': '{week} সপ্তাহ — তৃতীয় ত্রৈমাসিক, বাড়তি নজর দরকার',
    'week.ok': '{week} সপ্তাহ — নিয়মিত দেখার পর্যায়',
    'prev_preeclampsia.noted': 'আপনার ইতিহাসে আছে — আবার হওয়ার ঝুঁকি বাড়ায়; সাধারণত কম মাত্রার অ্যাসপিরিন দেওয়া হয়',
    'prev_gdm.noted': 'আপনার ইতিহাসে আছে — আবার হতে পারে; আগেভাগে গ্লুকোজ পরীক্ষা করানো হয়',
    'prev_preterm.noted': 'আপনার ইতিহাসে আছে — এর জন্যই জরায়ুমুখ পরীক্ষা করা হয়',
    'prev_csection.noted': 'আপনার ইতিহাসে আছে — অপারেশনের ব্যবস্থা আছে এমন হাসপাতালে প্রসবের পরিকল্পনা করুন',
    'prev_stillbirth.noted': 'আপনার ইতিহাসে আছে — বিশেষজ্ঞের যত্ন ও বাড়তি পরীক্ষা চেয়ে নিন',
    'multiples.twins': 'যমজ — আরও কাছ থেকে নজর, বেশি শক্তি ও আয়রন দরকার',
    'multiples.triplets': 'তিন বা তার বেশি — পুরো সময় বিশেষজ্ঞের নজরদারি',
    'many_births.noted': 'এর আগে {n} বার — প্রসবের পর রক্তক্ষরণের ঝুঁকি বেশি, তাই হাসপাতালে প্রসব করুন',
    'rh.noted': '২৮ সপ্তাহে এবং রক্তপাত বা পড়ে যাওয়ার পর অ্যান্টি-ডি ইনজেকশনের কথা জিজ্ঞেস করুন',
    'signs.emergency': '{name} — এখনই হাসপাতালে যাওয়া দরকার',
    'signs.today': '{name} — আজই ডাক্তার দেখানো দরকার',
    'signs.check': '{name} — চেনা যায়নি, তাই কাউকে দেখানো দরকার',
    'signs.soon': '{name} — এই সপ্তাহে স্বাস্থ্যকর্মীকে দেখান',
  },
};

const fill = (template, vars) => String(template).replace(
  /\{(\w+)\}/g,
  (whole, key) => (key in vars ? String(vars[key]) : whole),
);

/** A language we actually have, falling back to English. */
const pick = (lang) => (lang === 'bn' ? 'bn' : 'en');

module.exports = {
  LEVELS,
  NAMES,
  DETAILS,

  level: (band, lang) => LEVELS[pick(lang)][band] ?? LEVELS.en[band],
  name: (id, lang) => NAMES[pick(lang)][id] ?? NAMES.en[id],
  detail: (key, vars, lang) => fill(
    DETAILS[pick(lang)][key] ?? DETAILS.en[key],
    vars,
  ),
};
