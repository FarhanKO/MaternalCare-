/**
 * Conditions a mother may have on her record, and what each one changes.
 *
 * One list for everything that reads her conditions: the risk score, the
 * exercise plan and the care plan. Before this each had its own, and a kidney
 * patient was unknown to all three.
 *
 *   re        how it is written on a profile, in English or Bangla
 *   unless    a match that is really another condition: "pre-eclampsia" is
 *             not eclampsia (no lookbehind: older iPhones cannot read it)
 *   points    towards the risk score: 55 is High on its own, 25 is Medium
 *   when      'pregnant' if it only means something while pregnant
 *   move      the hardest exercise allowed: none | gentle | light | moderate
 *   moveText  why
 *   care      [title, text] for her care plan
 */
export const CONDITIONS = [
  /* ---- this pregnancy */
  { id: 'eclampsia', en: 'Eclampsia', bn: 'এক্লাম্পসিয়া', points: 85, re: /(\bpre-?\s?|\b)eclampsia|(প্রি-?\s?)?এক্লাম্পসিয়া/i, unless: /^(pre|প্রি)/i, move: 'none', moveText: 'After eclampsia, rest until your doctor says otherwise.' },
  { id: 'preeclampsia', en: 'Pre-eclampsia', bn: 'প্রি-এক্লাম্পসিয়া', points: 60, re: /pre-?\s?eclampsia|tox(a)?emia|\bpih\b|প্রি-?\s?এক্লাম্পসিয়া/i, move: 'gentle', moveText: 'Pre-eclampsia on your record — keep to gentle movement and follow your clinician’s plan.', care: ['Blood pressure every day, and know when to go in', 'Go to hospital now with a severe headache, blurred vision, pain under the ribs, breathlessness or sudden swelling of the face or hands. This can begin or worsen in the weeks after birth too.'] },
  { id: 'praevia', en: 'Placenta praevia', bn: 'গর্ভফুল নিচে থাকা', points: 55, when: 'pregnant', re: /placenta\s*pr(a|ae|e)?vi|low[- ]?lying placenta|placenta (is )?low|গর্ভফুল নিচে|প্লাসেন্টা প্রিভিয়া/i, move: 'gentle', moveText: 'A low-lying placenta means exercise beyond gentle movement needs your obstetrician’s go-ahead.', care: ['Any bleeding means hospital, straight away', 'With a low placenta, bleeding can be painless and sudden. Avoid sex and internal examinations unless your doctor agrees, plan the birth in a hospital that can operate and give blood, and arrange transport and two blood donors now.'] },
  { id: 'accreta', en: 'Placenta accreta', bn: 'গর্ভফুল জরায়ুতে গেঁথে যাওয়া', points: 85, when: 'pregnant', re: /accreta|increta|percreta/i, move: 'gentle', moveText: 'With placenta accreta, only gentle movement unless your obstetrician agrees to more.', care: ['Plan the birth at a specialist hospital', 'Placenta accreta needs a planned operation with blood ready. Any bleeding means going in at once.'] },
  { id: 'cervix', en: 'Weak or short cervix', bn: 'জরায়ুমুখ দুর্বল', points: 55, when: 'pregnant', re: /cerclage|cervical (insufficiency|incompetence)|(short|weak|incompetent) cervix|cervical stitch/i, label: 'cervical insufficiency', move: 'gentle', moveText: 'With a weak or stitched cervix, keep to gentle movement unless your obstetrician says more is fine.', care: ['Know the early signs of labour', 'Tightening, pressure low down, a change in discharge, leaking or bleeding before 37 weeks: go to hospital, do not wait.'] },
  { id: 'waters_gone', en: 'Waters broken early', bn: 'আগেভাগে পানি ভাঙা', points: 85, when: 'pregnant', re: /ruptured membranes|waters? (have )?(broke|broken)|\bp?prom\b|leaking (fluid|liquor)/i, label: 'ruptured membranes', move: 'none', moveText: 'With your waters broken, do not exercise — contact your maternity unit.' },
  { id: 'preterm_threat', en: 'Threatened early labour', bn: 'আগেভাগে প্রসবের আশঙ্কা', points: 60, when: 'pregnant', re: /threatened (preterm|premature)|(preterm|premature) (labou?r|contractions)/i, move: 'none', moveText: 'With a threatened early labour, rest until your obstetrician clears you.' },
  { id: 'threatened_misc', en: 'Threatened miscarriage', bn: 'গর্ভপাতের আশঙ্কা', points: 40, when: 'pregnant', re: /threatened (miscarriage|abortion)/i, move: 'gentle', moveText: 'After bleeding in this pregnancy, keep to gentle movement until your doctor has checked you.' },
  { id: 'fgr', en: 'Baby growing slowly', bn: 'গর্ভের শিশুর কম বৃদ্ধি', points: 55, when: 'pregnant', re: /growth restrict|\b(iugr|fgr|sga)\b|small for (dates|gestational)|baby (is )?(too )?small|কম বৃদ্ধি/i, move: 'gentle', moveText: 'When the baby is growing slowly, keep activity gentle and let your obstetrician guide you.', care: ['Movements matter more for you', 'With a small baby, go in the same day for any change in movements, and keep every growth scan.'] },
  { id: 'fluid', en: 'Too much or too little water around the baby', bn: 'গর্ভের পানি কম বা বেশি', points: 40, when: 'pregnant', re: /oligohydramnios|poly?hydramnios|(low|less|excess|too much|too little) (amniotic|liquor)|পানি কম|পানি বেশি/i, move: 'light', moveText: 'With too much or too little water around the baby, keep it light.' },
  { id: 'icp', en: 'Cholestasis of pregnancy', bn: 'গর্ভকালীন কোলেস্টেসিস', points: 55, when: 'pregnant', re: /cholestasis|\bicp\b|bile acid/i, move: 'light', moveText: 'With cholestasis, keep it light and cool; heat makes the itching worse.', care: ['Ask when your next bile acid test is', 'The timing of the birth is planned around bile acid levels. Go in the same day for any change in movements.'] },
  { id: 'hyperemesis', en: 'Severe vomiting of pregnancy', bn: 'গর্ভাবস্থায় তীব্র বমি', points: 25, when: 'pregnant', re: /hyperemesis/i, move: 'gentle', moveText: 'While you cannot keep food or fluids down, rest and keep to gentle movement.' },
  { id: 'gdm', en: 'Diabetes', bn: 'ডায়াবেটিস', points: 40, re: /gestational diabetes|diabet|\bgdm\b|\bt[12]dm\b|ডায়াবেটিস|ডায়াবেটিক/i, label: 'diabetes' },
  { id: 'malposition', en: 'Baby not head-down', bn: 'বাচ্চা উল্টো বা আড়াআড়ি', points: 25, when: 'pregnant', re: /breech|transverse lie|oblique lie/i, care: ['Plan the birth in a hospital', 'If your waters break or labour starts while the baby is not head-down, go straight in: the cord can slip out first.'] },
  { id: 'iso', en: 'Rh antibodies', bn: 'আরএইচ অ্যান্টিবডি', points: 55, when: 'pregnant', re: /isoimmuni[sz]|alloimmuni[sz]|rh(esus)? (antibod|sensiti[sz]|disease)|coombs positive/i, care: ['You need specialist scans', 'Antibodies in your blood can make the baby anaemic. Anti-D no longer helps once they are there, so ask for referral to a fetal medicine unit.'] },
  { id: 'ivf', en: 'IVF pregnancy', bn: 'আইভিএফ গর্ভাবস্থা', points: 10, when: 'pregnant', re: /\bivf\b|\bicsi\b|test ?tube/i },

  /* ---- heart, vessels, blood */
  { id: 'heart', en: 'Heart condition', bn: 'হৃদরোগ', points: 60, re: /(heart|cardiac) (disease|failure|condition|problem|attack|surgery|defect)|cardiomyopathy|valv(e|ular) (disease|heart)|mitral|aortic|congenital heart|rheumatic (heart|fever)|arrhythmi|\bavsd\b|\bvsd\b|\basd\b|হৃদরোগ|হার্টের (সমস্যা|রোগ)|বাতজ্বর/i, label: 'heart condition', move: 'gentle', moveText: 'With a heart condition, your cardiologist or obstetrician should set your exercise level.', care: ['You need a heart doctor as well as an obstetrician', 'Breathlessness lying down, a racing or irregular heart, or swelling that builds quickly means going in now. The first days after birth carry the most strain.'] },
  { id: 'pulm_htn', en: 'High pressure in the lungs', bn: 'ফুসফুসে উচ্চ রক্তচাপ', points: 85, re: /pulmonary hypertension/i, move: 'none', moveText: 'With pulmonary hypertension, do not exercise unless your specialist has set a plan.', care: ['This needs specialist care now', 'Pregnancy with pulmonary hypertension is very high risk. See a specialist before planning a pregnancy, or at once if you are pregnant.'] },
  { id: 'htn', en: 'High blood pressure', bn: 'উচ্চ রক্তচাপ', points: 40, unless: /^pulmonary/i, re: /(pulmonary )?hypertension|high (blood pressure|bp)|\bhtn\b|উচ্চ রক্তচাপ|হাই (প্রেসার|প্রেশার)/i, label: 'high blood pressure', move: 'moderate', moveText: 'With high blood pressure, avoid straining and holding your breath, and check your BP regularly.', care: ['Ask about aspirin and your tablets', 'With high blood pressure, a daily low-dose aspirin started before 20 weeks lowers the risk of pre-eclampsia. Some blood pressure tablets are unsafe in pregnancy: have yours checked, but do not stop them on your own.'] },
  { id: 'clot', en: 'Blood clot, now or before', bn: 'রক্ত জমাট বাঁধা', points: 55, re: /\bdvt\b|deep vein|thrombosis|embolism|blood clot|\bpe\b(?=.*(lung|clot))|রক্ত জমাট/i, move: 'gentle', moveText: 'With a blood clot now or in the past, get your doctor’s go-ahead before more than gentle walking.', care: ['Ask about blood-thinning injections', 'A past clot usually means injections in pregnancy and for six weeks after birth. One swollen or painful leg, chest pain or breathlessness means going in now.'] },
  { id: 'aps', en: 'Lupus or antiphospholipid syndrome', bn: 'লুপাস বা এপিএস', points: 60, re: /lupus|\bsle\b|antiphospholipid|\bapl?s\b(?! )|thrombophilia|factor v/i, move: 'light', moveText: 'With lupus or a clotting condition, keep it light unless your specialist agrees to more.', care: ['Ask about aspirin and blood-thinning injections early', 'These conditions raise the risk of clots, pre-eclampsia and loss, and treatment works best when it starts early.'] },
  { id: 'bleeding_disorder', en: 'Bleeding disorder', bn: 'রক্তক্ষরণজনিত রোগ', points: 55, re: /ha?emophilia|von willebrand|bleeding disorder|\bitp\b|low platelets|thrombocytop/i, move: 'light', moveText: 'With a bleeding disorder, avoid anything with a risk of falls or knocks.', care: ['Tell the team before any injection or birth plan', 'Plan the birth where blood products are available, and take no aspirin or ibuprofen unless your specialist has said so.'] },
  { id: 'thalassaemia', en: 'Thalassaemia or sickle cell', bn: 'থ্যালাসেমিয়া বা সিকল সেল', points: 40, re: /thalass?a?emi|sickle|ha?emoglobin e\b|\bhbe\b|থ্যালাসেমিয়া/i, move: 'light', moveText: 'With thalassaemia or sickle cell, keep it light, drink plenty and avoid getting hot or short of breath.', care: ['Have the baby’s father tested too', 'If both parents carry thalassaemia, a baby can have the severe form. Take folic acid as prescribed, and ask before taking iron: it is not right for everyone with thalassaemia.'] },
  { id: 'severe_anaemia', en: 'Severe anaemia', bn: 'তীব্র রক্তশূন্যতা', points: 55, re: /severe an(a)?emi|(hb|ha?emoglobin)\s*(of|is|:)?\s*[4-6](\.\d)?\b|তীব্র রক্তশূন্যতা/i, move: 'gentle', moveText: 'Severe anaemia strains the heart — gentle movement only until it is treated.', care: ['Severe anaemia needs treatment, not only diet', 'You may need iron by drip or a transfusion before the birth. Breathlessness or a racing heart at rest means going in now.'] },
  { id: 'anaemia', en: 'Anaemia', bn: 'রক্তশূন্যতা', points: 25, re: /an(a)?emi|low (iron|ha?emoglobin)|রক্তশূন্যতা|রক্তস্বল্পতা/i, label: 'anaemia', move: 'light', moveText: 'Anaemia makes you tire and get breathless sooner — keep it light until your iron is back up.' },

  /* ---- organs, hormones, nerves */
  { id: 'kidney', en: 'Kidney disease', bn: 'কিডনি রোগ', points: 60, re: /kidney (disease|failure|problem|transplant)|renal|nephr(itis|otic|opathy)|\bckd\b|dialysis|কিডনি/i, move: 'light', moveText: 'With kidney disease, keep it light and ask your specialist about anything more.', care: ['Have blood pressure and urine checked at every visit', 'Kidney disease raises the risk of pre-eclampsia. Avoid ibuprofen and diclofenac altogether, and ask your kidney doctor before changing protein or salt.'] },
  { id: 'liver', en: 'Liver disease', bn: 'লিভারের রোগ', points: 40, re: /cirrhosis|liver (disease|failure|problem)|hepatitis (?!b\b|c\b)|লিভার/i, move: 'light', moveText: 'With liver disease, keep it light until your doctor agrees to more.' },
  { id: 'lung', en: 'Lung disease', bn: 'ফুসফুসের রোগ', points: 40, re: /restrictive lung|pulmonary fibrosis|\bcopd\b|lung disease|bronchiectasis/i, label: 'lung disease', move: 'gentle', moveText: 'With a lung condition, get your doctor’s advice before anything more than gentle exercise.' },
  { id: 'asthma', en: 'Asthma', bn: 'হাঁপানি', points: 10, re: /asthma|হাঁপানি|অ্যাজমা/i, care: ['Keep using your inhaler', 'Asthma inhalers are safe in pregnancy; uncontrolled asthma is not. Go in now if the reliever is not helping or you cannot finish a sentence.'] },
  { id: 'epilepsy', en: 'Epilepsy', bn: 'মৃগী রোগ', points: 40, re: /epilep|seizure disorder|\bseizures?\b|মৃগী/i, care: ['Do not stop your epilepsy medicine', 'Stopping suddenly is more dangerous than taking it. Valproate can harm a baby, so ask today whether yours should be changed. Take 5 mg folic acid if your doctor prescribes it, shower rather than bathe, and any fit in pregnancy means hospital.'] },
  { id: 'thyroid', en: 'Thyroid condition', bn: 'থাইরয়েড সমস্যা', points: 25, re: /thyroid|graves|hashimoto|থাইরয়েড/i, care: ['Have your thyroid checked each trimester', 'The dose usually needs to go up in pregnancy and down again after. Take the tablet on an empty stomach, four hours apart from iron and calcium.'] },
  { id: 'cancer', en: 'Cancer, now or before', bn: 'ক্যান্সার', points: 55, re: /cancer|tumou?r|chemotherapy|ক্যান্সার/i, move: 'light', moveText: 'With cancer now or in the past, let your specialist set your exercise level.' },
  { id: 'transplant', en: 'Organ transplant', bn: 'অঙ্গ প্রতিস্থাপন', points: 60, re: /transplant/i, move: 'light', moveText: 'After a transplant, let your specialist set your exercise level.' },
  { id: 'stroke', en: 'Previous stroke', bn: 'আগে স্ট্রোক', points: 60, re: /\bstroke\b|স্ট্রোক/i, move: 'light', moveText: 'After a stroke, get your doctor’s advice before more than light exercise.' },

  /* ---- infections */
  { id: 'hepb', en: 'Hepatitis B', bn: 'হেপাটাইটিস বি', points: 25, re: /hepatitis b\b|\bhbv\b|hbs ?ag|হেপাটাইটিস.?বি/i, care: ['Your baby needs a vaccine within 24 hours of birth', 'Hepatitis B can pass to the baby at birth. The birth-dose vaccine, with immunoglobulin where available, prevents most cases, so tell the birth team in advance and plan to give birth where both can be given. Breastfeeding is safe once the baby has had them.'] },
  { id: 'hepc', en: 'Hepatitis C', bn: 'হেপাটাইটিস সি', points: 25, re: /hepatitis c\b|\bhcv\b/i, care: ['Tell the birth team about hepatitis C', 'The baby will be tested later. Breastfeeding is usually safe unless the nipples are cracked or bleeding.'] },
  { id: 'hiv', private: true, en: 'HIV', bn: 'এইচআইভি', points: 40, re: /\bhiv\b|\baids\b|এইচআইভি/i, care: ['Your treatment protects your baby', 'With medicine taken every day, most babies are born without HIV. Do not miss doses, and ask your clinic about the baby’s medicine and feeding before the birth.'] },
  { id: 'syphilis', private: true, en: 'Syphilis', bn: 'সিফিলিস', points: 40, re: /syphilis|সিফিলিস/i, care: ['Get treated now, with your partner', 'Penicillin early in pregnancy protects the baby. Your partner needs treatment too, and the baby should be checked at birth.'] },
  { id: 'tb', en: 'Tuberculosis', bn: 'যক্ষ্মা', points: 40, re: /tubercul|\btb\b|যক্ষ্মা/i, move: 'light', moveText: 'While being treated for tuberculosis, keep it light.', care: ['Finish the tuberculosis treatment', 'Treatment is free at government centres and is needed in pregnancy. The baby may need medicine as well.'] },
  { id: 'malaria', en: 'Malaria', bn: 'ম্যালেরিয়া', points: 40, re: /malaria|ম্যালেরিয়া/i, move: 'gentle', moveText: 'Rest while you have malaria.' },

  /* ---- mind */
  { id: 'severe_mental', en: 'Bipolar disorder or psychosis', bn: 'বাইপোলার বা সাইকোসিস', points: 40, private: true, re: /bipolar|psychosis|schizo/i, care: ['Make a plan for the weeks after birth', 'The risk of a severe episode is highest in the first weeks after a birth. Do not stop medicine on your own, and tell someone at home which early signs to watch for.'] },
  { id: 'depression', en: 'Depression or anxiety', bn: 'বিষণ্ণতা বা উদ্বেগ', points: 10, private: true, re: /depressi|anxiety disorder|\bptsd\b|বিষণ্ণতা/i, care: ['Tell your team early', 'Depression in the past makes it more likely now, and it is treatable. Do not stop medicine on your own.'] },

  /* ---- before this pregnancy */
  { id: 'scar', en: 'Scar on the womb', bn: 'জরায়ুতে আগের অপারেশন', points: 25, re: /(previous|past|prior|had|\d) ?(c-?\s?sections?|caesareans?|cesareans?)|myomectomy|uterine (scar|rupture)|আগের সিজার|সিজার হয়েছ/i, when: 'pregnant', care: ['Plan to give birth in a hospital that can operate', 'A scar on the womb can open in labour. Do not labour at home, and do not let anyone give an injection to speed labour outside a hospital. Ask at your scan where the placenta is lying.'] },
  { id: 'fibroid', en: 'Fibroids', bn: 'ফাইব্রয়েড', points: 10, when: 'pregnant', re: /fibroid|ফাইব্রয়েড/i },
  { id: 'fistula', en: 'Repaired fistula', bn: 'ফিস্টুলা অপারেশন', points: 55, when: 'pregnant', re: /fistula|ফিস্টুলা/i, care: ['Plan a caesarean in hospital', 'After a fistula repair, a planned caesarean protects the repair.'] },

  /* ---- habits and size */
  { id: 'tobacco', en: 'Smoking or tobacco', bn: 'ধূমপান বা তামাক', points: 10, re: /smok(e|er|ing)(?!-?free)|tobacco|jorda|gul\b|জর্দা|তামাক|ধূমপান/i, care: ['Stopping now helps at any week', 'Jorda, gul and sada pata reach the baby just as cigarettes do. Ask at your clinic for help to stop, and ask others not to smoke at home.'] },
  { id: 'bed_rest', en: 'Bed rest', bn: 'সম্পূর্ণ বিশ্রাম', points: 25, re: /bed\s*-?rest/i, label: 'bed rest', move: 'none', moveText: 'You are on bed rest — only breathing and relaxation until your doctor says otherwise.', care: ['Ask about clots while you are resting', 'Long bed rest raises the risk of a clot. Move your ankles every hour, drink plenty, and ask whether you need injections.'] },
];

const NOT = /\b(no|not|never|without|denies|nil|none|negative for|cleared|ruled out)\b[^,;.\n]*$/i;
const FAMILY = /\b(family|mother|father|sister|brother|parents?|husband|aunt|uncle|grand\w+)\b[^,;.\n]*$/i;
const NOT_AFTER = /^[^,;.\n]{0,12}\b(negative|ruled out|excluded)\b|^[^,;.\n]{0,8}(নেই|নাই|ছিল না)/i;
const FAMILY_AFTER = /^[^,;.\n]{0,6}\b(in|runs in) (the |my )?family\b/i;

const PAST = /\b(previous(ly)?|past|prior|history of|earlier|last pregnancy|last time|had)\b[^,;.\n]*$|আগের[^,;.\n]*$/i;
const PAST_AFTER = /^[^,;.\n]{0,12}\b(in|during|with|after) (my |her |the )?(last|previous|first|second|past|earlier) |^[^,;.\n]{0,8}(before|in the past|years ago)\b/i;
/** Over once that pregnancy is over: a history of it is a risk, not a limit on today. */
const ENDS_WITH_PREGNANCY = new Set([
  'eclampsia', 'preeclampsia', 'praevia', 'accreta', 'cervix', 'waters_gone', 'preterm_threat',
  'threatened_misc', 'fgr', 'fluid', 'icp', 'hyperemesis', 'malposition',
]);

/**
 * The conditions in a free-text field. "No diabetes" and "mother has
 * diabetes" are both about somebody not having it, so neither counts.
 */
export function conditionsIn(text, { pregnant = true, stage } = {}) {
  const over = stage === 'planning' || stage === 'parent' || stage === 'general';
  const raw = String(text || '').normalize('NFC');
  if (!raw.trim()) return [];
  const found = [];
  for (const c of CONDITIONS) {
    if (c.when === 'pregnant' && !pregnant) continue;
    const re = new RegExp(c.re.source.normalize('NFC'), 'gi');
    let hit = null;
    for (const m of raw.matchAll(re)) {
      if (c.unless?.test(m[0])) continue;
      const before = raw.slice(0, m.index).split(/[,;.\n]|\bbut\b/i).pop();
      const after = raw.slice(m.index + m[0].length);
      if (NOT.test(before) || FAMILY.test(before) || NOT_AFTER.test(after) || FAMILY_AFTER.test(after)) continue;
      const ends = ENDS_WITH_PREGNANCY.has(c.id) || (c.id === 'gdm' && /gestational|gdm/i.test(m[0]));
      const past = ends && (over || PAST.test(before) || PAST_AFTER.test(after));
      hit = past ? { ...c, past: true, points: Math.min(c.points, 30), move: undefined } : c;
      if (!past) break;
    }
    if (hit) found.push(hit);
  }
  const has = (id) => found.some((c) => c.id === id);
  return found.filter((c) => !(c.id === 'anaemia' && (has('severe_anaemia') || has('thalassaemia')))
    && !(c.id === 'htn' && has('preeclampsia') && !/chronic|essential|high blood pressure|\bhtn\b/i.test(raw)));
}

/** True when her blood group is Rh-negative, however it was typed. */
export function rhNegative(group) {
  const g = String(group || '').trim();
  if (!g) return false;
  return /[-−–—]\s*(ve)?$/i.test(g) || /\bneg/i.test(g) || /নেগেটিভ/.test(g);
}
