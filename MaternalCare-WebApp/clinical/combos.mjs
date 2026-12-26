/**
 * Things that mean more together than apart.
 *
 * A headache can wait and so can puffy hands; the two together after 20 weeks
 * cannot. `all` is a list of groups: one id from every group must be present.
 * Ids are signs, readings (`v:bp_high`) or conditions (`c:heart`).
 */
const CARE = ['pregnant', 'new-mother', 'loss'];
const HOT = ['fever', 'v:temp_fever', 'v:temp_high_fever'];
const PAIN = ['belly_pain', 'belly_cramps', 'hard_belly'];
const BLOOD = ['bleeding', 'heavy_bleeding', 'clots'];

export const COMBOS = [
  {
    id: 'pe_bp', stage: CARE, level: 'emergency', src: 'nhs_pe',
    all: [['v:bp_high', 'v:bp_crisis', 'c:preeclampsia'], ['headache', 'severe_headache', 'blurred_vision', 'face_swelling', 'upper_belly', 'breathless', 'breathless_flat', 'vomiting', 'vomit_all', 'no_urine']],
    en: ['High blood pressure with a warning sign', 'Together these point to severe pre-eclampsia. Go to hospital now, lying on your left side on the way, and tell them both.'],
    bn: ['উচ্চ রক্তচাপের সঙ্গে বিপদচিহ্ন', 'দুটি একসঙ্গে গুরুতর প্রি-এক্লাম্পসিয়ার লক্ষণ। বাঁ কাতে শুয়ে এখনই হাসপাতালে যান এবং দুটোই জানান।'],
  },
  {
    id: 'pe_signs', stage: CARE, from: 20, level: 'emergency', src: 'nhs_pe',
    all: [['headache', 'severe_headache', 'blurred_vision'], ['blurred_vision', 'face_swelling', 'upper_belly']],
    en: ['Two signs of pre-eclampsia together', 'Your blood pressure must be measured now, not tomorrow. Go to hospital, even if you feel well enough to wait.'],
    bn: ['প্রি-এক্লাম্পসিয়ার দুটি লক্ষণ একসঙ্গে', 'এখনই রক্তচাপ মাপা দরকার, কাল নয়। ভালো লাগলেও হাসপাতালে যান।'],
  },
  {
    id: 'ectopic', stage: ['pregnant'], to: 14, level: 'emergency', src: 'nhs_ectopic',
    all: [PAIN, [...BLOOD, 'dizzy', 'fainted', 'shoulder_tip']],
    en: ['Early pregnancy: pain with another warning sign', 'This can be a pregnancy outside the womb, which can bleed inside without warning. Go to hospital now and do not go alone.'],
    bn: ['গর্ভের শুরুতে ব্যথার সঙ্গে আরেকটি বিপদচিহ্ন', 'জরায়ুর বাইরে গর্ভধারণ হতে পারে, ভেতরে হঠাৎ রক্তক্ষরণ হয়। কাউকে সঙ্গে নিয়ে এখনই হাসপাতালে যান।'],
  },
  {
    id: 'ectopic_planning', stage: ['planning', 'general'], level: 'emergency', src: 'nhs_ectopic',
    all: [PAIN, ['missed_period', 'shoulder_tip', 'fainted']],
    en: ['Belly pain with a missed period, shoulder pain or fainting', 'You could be pregnant without knowing, and the pregnancy could be outside the womb. Go to hospital now.'],
    bn: ['পেটব্যথার সঙ্গে মাসিক বন্ধ, কাঁধে ব্যথা বা অজ্ঞান হওয়া', 'না জেনেই গর্ভবতী হতে পারেন এবং গর্ভ জরায়ুর বাইরে থাকতে পারে। এখনই হাসপাতালে যান।'],
  },
  {
    id: 'bleeding_pain', stage: ['pregnant'], from: 15, level: 'emergency', src: 'mcpc',
    all: [[...PAIN, 'contractions'], BLOOD],
    en: ['Bleeding with pain', 'The placenta may be coming away. Go to hospital now, lying on your left side.'],
    bn: ['রক্তপাতের সঙ্গে ব্যথা', 'গর্ভফুল আলাদা হয়ে যেতে পারে। বাঁ কাতে শুয়ে এখনই হাসপাতালে যান।'],
  },
  {
    id: 'shock', level: 'emergency', src: 'mewc',
    all: [BLOOD, ['dizzy', 'fainted', 'palpitations', 'pale_weak', 'confused', 'v:heart_high', 'v:heart_very_high', 'v:bp_low', 'v:bp_very_low']],
    en: ['Bleeding and signs of losing too much blood', 'Go to hospital now. Lie flat with your legs raised, keep warm, and ask relatives who can give blood to come along.'],
    bn: ['রক্তপাত ও বেশি রক্তক্ষরণের লক্ষণ', 'এখনই হাসপাতালে যান। পা উঁচু করে শুয়ে থাকুন, গরম থাকুন, রক্ত দিতে পারেন এমন আত্মীয়দের সঙ্গে নিন।'],
  },
  {
    id: 'sepsis', stage: CARE, level: 'emergency', src: 'nhs_sepsis',
    all: [[...HOT, 'v:temp_low', 'v:temp_very_low'], ['smelly_discharge', ...PAIN, 'breathless', 'palpitations', 'no_urine', 'wound', 'waters', 'urine_pain', 'pale_weak', 'v:heart_high', 'v:heart_very_high', 'v:bp_low', 'v:bp_very_low']],
    en: ['Fever with a sign the infection is spreading', 'This can become sepsis within hours. Go to hospital now and say you are pregnant or have recently given birth.'],
    bn: ['জ্বরের সঙ্গে সংক্রমণ ছড়ানোর লক্ষণ', 'কয়েক ঘণ্টায় গুরুতর হতে পারে। এখনই হাসপাতালে যান এবং জানান আপনি গর্ভবতী বা সদ্য মা হয়েছেন।'],
  },
  {
    id: 'lung_clot', level: 'emergency', src: 'nhs_dvt',
    all: [['breathless', 'breathless_flat', 'chest_pain'], ['one_leg', 'palpitations', 'cough_blood', 'c:clot', 'v:heart_high', 'v:heart_very_high']],
    en: ['Breathlessness or chest pain with a sign of a clot', 'A clot may have reached the lung. Go to hospital now and keep still on the way.'],
    bn: ['শ্বাসকষ্ট বা বুকে ব্যথার সঙ্গে রক্ত জমাটের লক্ষণ', 'জমাট রক্ত ফুসফুসে পৌঁছে থাকতে পারে। এখনই হাসপাতালে যান, পথে নড়াচড়া কম করুন।'],
  },
  {
    id: 'heart_strain', stage: CARE, level: 'emergency', src: 'cdc',
    all: [['breathless_flat', 'c:heart', 'c:pulm_htn', 'c:severe_anaemia'], ['swelling', 'palpitations', 'cough', 'breathless', 'dizzy']],
    en: ['Signs the heart is under strain', 'Go to hospital now, sitting upright. Tell them about any heart condition or severe anaemia.'],
    bn: ['হৃদযন্ত্রে চাপ পড়ার লক্ষণ', 'সোজা হয়ে বসে এখনই হাসপাতালে যান। হৃদরোগ বা তীব্র রক্তশূন্যতা থাকলে জানান।'],
  },
  {
    id: 'dengue_warning', level: 'emergency', src: 'who_dengue',
    all: [[...HOT, 'dengue'], ['vomit_all', 'vomit_blood', 'gum_bleed', 'stool_blood', 'belly_pain', 'fainted']],
    en: ['Fever with a dengue warning sign', 'Severe dengue can start as the fever falls. Go to hospital now. Take no ibuprofen, diclofenac or aspirin.'],
    bn: ['জ্বরের সঙ্গে ডেঙ্গুর বিপদচিহ্ন', 'জ্বর কমার সময়ই গুরুতর ডেঙ্গু শুরু হতে পারে। এখনই হাসপাতালে যান। আইবুপ্রোফেন, ডাইক্লোফেনাক বা অ্যাসপিরিন খাবেন না।'],
  },
  {
    id: 'meningitis', level: 'emergency', src: 'convention',
    all: [HOT, ['headache', 'severe_headache'], ['stiff_neck', 'confused', 'rash', 'vomit_all', 'vomiting', 'blurred_vision']],
    en: ['Fever, headache and another warning sign', 'This can be an infection around the brain. Go to hospital now.'],
    bn: ['জ্বর, মাথাব্যথা ও আরেকটি বিপদচিহ্ন', 'মস্তিষ্কের চারপাশে সংক্রমণ হতে পারে। এখনই হাসপাতালে যান।'],
  },
  {
    id: 'dry', level: 'emergency', src: 'cdc',
    all: [['vomiting', 'vomit_all', 'diarrhoea', 'c:hyperemesis'], ['no_urine', 'fainted', 'confused']],
    en: ['Losing fluid faster than you can replace it', 'You need fluids by drip. Go to hospital now, sipping oral saline on the way.'],
    bn: ['শরীর থেকে পানি বেশি বেরিয়ে যাচ্ছে', 'শিরায় স্যালাইন দরকার। অল্প অল্প খাবার স্যালাইন খেতে খেতে এখনই হাসপাতালে যান।'],
  },
  {
    id: 'hypo', level: 'emergency', src: 'nhs_hypo',
    all: [['low_sugar', 'v:sugar_low', 'v:sugar_very_low', 'c:gdm'], ['confused', 'fainted', 'fit']],
    en: ['Low blood sugar affecting the brain', 'If she is awake and can swallow, give three teaspoons of sugar in water now. If not, put nothing in her mouth. Either way, go to hospital now.'],
    bn: ['রক্তে চিনি কমে জ্ঞান কমে যাওয়া', 'জ্ঞান থাকলে ও গিলতে পারলে এখনই পানিতে ৩ চা-চামচ চিনি দিন। না পারলে মুখে কিছু দেবেন না। দুই ক্ষেত্রেই এখনই হাসপাতালে নিন।'],
  },
  {
    id: 'ketoacidosis', level: 'emergency', src: 'convention',
    all: [['v:sugar_very_high', 'v:sugar_crisis', 'v:sugar_high', 'stopped_medicine'], ['vomiting', 'vomit_all', 'breathless', 'belly_pain', 'confused', 'thirst']],
    en: ['High blood sugar with a warning sign', 'High sugar can turn the blood acidic, which is dangerous for you and the baby. Go to hospital now. Do not stop insulin.'],
    bn: ['বেশি চিনির সঙ্গে বিপদচিহ্ন', 'রক্ত অম্লীয় হয়ে যেতে পারে, মা ও বাচ্চা দুজনেরই বিপদ। এখনই হাসপাতালে যান। ইনসুলিন বন্ধ করবেন না।'],
  },
  {
    id: 'movement_plus', stage: ['pregnant'], from: 24, level: 'emergency', src: 'nhs_help',
    all: [['less_movement', 'no_movement'], [...BLOOD, ...PAIN, 'waters', 'itching', 'injury', 'severe_headache', 'v:bp_high', 'v:bp_crisis', 'c:fgr', 'c:icp', 'c:preeclampsia', 'c:gdm', ...HOT]],
    en: ['Fewer movements with another warning sign', 'The baby needs checking now. Go to your maternity unit at any hour.'],
    bn: ['নড়াচড়া কমার সঙ্গে আরেকটি বিপদচিহ্ন', 'বাচ্চাকে এখনই পরীক্ষা করা দরকার। যত রাতই হোক, মাতৃসেবা কেন্দ্রে যান।'],
  },
  {
    id: 'praevia_bleed', stage: ['pregnant'], level: 'emergency', src: 'mcpc',
    all: [['c:praevia', 'c:accreta'], [...BLOOD, 'contractions', ...PAIN]],
    en: ['Low placenta with bleeding or pain', 'With a low placenta this can turn heavy in minutes. Go to a hospital that can operate and give blood, now.'],
    bn: ['গর্ভফুল নিচে, সঙ্গে রক্ত বা ব্যথা', 'কয়েক মিনিটেই বেশি রক্তপাত হতে পারে। অপারেশন ও রক্ত দেওয়ার ব্যবস্থা আছে এমন হাসপাতালে এখনই যান।'],
  },
  {
    id: 'scar_pain', stage: ['pregnant'], from: 24, level: 'emergency', src: 'mcpc',
    all: [['c:scar'], [...PAIN, 'contractions', ...BLOOD]],
    en: ['Pain or labour with a scar on the womb', 'The old scar can open in labour. Go to a hospital that can operate now; do not wait at home.'],
    bn: ['আগের সিজারের পর ব্যথা বা প্রসব শুরু', 'আগের সেলাই খুলে যেতে পারে। বাড়িতে অপেক্ষা না করে অপারেশনের ব্যবস্থা আছে এমন হাসপাতালে এখনই যান।'],
  },
  {
    id: 'liver', stage: CARE, level: 'emergency', src: 'who_general',
    all: [['jaundice'], ['vomiting', 'vomit_all', 'upper_belly', 'belly_pain', 'confused', 'gum_bleed', ...HOT]],
    en: ['Yellow eyes with another warning sign', 'The liver may be failing. Go to hospital now.'],
    bn: ['চোখ হলুদের সঙ্গে আরেকটি বিপদচিহ্ন', 'লিভার অকেজো হয়ে যেতে পারে। এখনই হাসপাতালে যান।'],
  },
  {
    id: 'injury_plus', stage: ['pregnant'], level: 'emergency', src: 'convention',
    all: [['injury', 'violence'], [...BLOOD, ...PAIN, 'waters', 'contractions', 'less_movement', 'no_movement', 'fainted']],
    private: ['violence'],
    en: ['An injury with another warning sign', 'The placenta may have been hurt. Go to hospital now, even if the pain is easing.'],
    bn: ['আঘাতের সঙ্গে আরেকটি বিপদচিহ্ন', 'গর্ভফুলে আঘাত লেগে থাকতে পারে। ব্যথা কমলেও এখনই হাসপাতালে যান।'],
  },
  {
    id: 'anti_d', stage: ['pregnant', 'loss'], level: 'today', src: 'nhs_rh',
    all: [['rh'], [...BLOOD, 'injury', 'miscarriage']],
    en: ['Ask about anti-D within 72 hours', 'Your blood group is Rh-negative. After bleeding, a blow to the belly or a loss, an anti-D injection protects future pregnancies.'],
    bn: ['৭২ ঘণ্টার মধ্যে অ্যান্টি-ডি নিন', 'আপনার রক্তের গ্রুপ নেগেটিভ। রক্তপাত, পেটে আঘাত বা গর্ভপাতের পর অ্যান্টি-ডি ইনজেকশন পরের গর্ভকে রক্ষা করে।'],
  },
];

COMBOS.child = [
  {
    id: 'fever_ill', level: 'emergency', src: 'imci',
    all: [['fever', 'dengue', 'v:temp_fever', 'v:temp_fever_high', 'v:temp_fever_young'], ['not_feeding', 'vomit_all', 'cry_abnormal', 'limb', 'belly', 'nose_bleed', 'cold', 'v:feeds_none', 'v:wetNappies_none']],
    en: ['Fever with a danger sign', 'Together these can mean a serious infection or severe dengue. Go to hospital now.'],
    bn: ['জ্বরের সঙ্গে বিপদচিহ্ন', 'গুরুতর সংক্রমণ বা তীব্র ডেঙ্গু হতে পারে। এখনই হাসপাতালে নিন।'],
  },
  {
    id: 'dry', level: 'emergency', src: 'imci',
    all: [['diarrhoea', 'vomiting', 'vomit_all', 'stool_blood'], ['nappies', 'not_feeding', 'v:wetNappies_few', 'v:wetNappies_none', 'v:feeds_few', 'v:feeds_none']],
    en: ['Losing fluid and not replacing it', 'Go to hospital now, giving oral saline by teaspoon on the way. Keep breastfeeding.'],
    bn: ['পানি বেরিয়ে যাচ্ছে, পূরণ হচ্ছে না', 'পথে চামচে করে খাবার স্যালাইন দিতে দিতে এখনই হাসপাতালে নিন। বুকের দুধ চালিয়ে যান।'],
  },
  {
    id: 'both_ends', level: 'today', src: 'nhs_dv',
    all: [['diarrhoea'], ['vomiting', 'vomit_all']],
    en: ['Diarrhoea and vomiting together', 'Fluid is lost twice as fast. Have the child seen today, and give oral saline after every loose stool.'],
    bn: ['ডায়রিয়া ও বমি একসঙ্গে', 'পানি দ্রুত কমে যায়। আজই দেখান, প্রতিবার পায়খানার পর খাবার স্যালাইন দিন।'],
  },
  {
    id: 'jaundice_ill', level: 'emergency', src: 'nhs_jaundice',
    all: [['jaundice'], ['not_feeding', 'sleepy', 'fever', 'cry_abnormal', 'cold', 'v:feeds_few', 'v:feeds_none', 'v:temp_low', 'v:temp_fever', 'v:temp_fever_high', 'v:temp_fever_young']],
    en: ['Jaundice in a baby who is unwell', 'High bilirubin can damage the brain within hours. Go to hospital now.'],
    bn: ['জন্ডিসের সঙ্গে বাচ্চা অসুস্থ', 'বেশি জন্ডিসে কয়েক ঘণ্টায় মস্তিষ্কের ক্ষতি হতে পারে। এখনই হাসপাতালে নিন।'],
  },
  {
    id: 'head_plus', level: 'emergency', src: 'convention',
    all: [['head_injury'], ['vomiting', 'vomit_all', 'sleepy', 'convulsions', 'cry_abnormal', 'blood', 'nose_bleed', 'limb']],
    en: ['A fall followed by another sign', 'There may be bleeding inside the head. Go to hospital now.'],
    bn: ['পড়ে যাওয়ার পর আরেকটি লক্ষণ', 'মাথার ভেতরে রক্তক্ষরণ হতে পারে। এখনই হাসপাতালে নিন।'],
  },
  {
    id: 'blocked', level: 'emergency', src: 'imci',
    all: [['no_stool', 'constipation', 'belly'], ['vomiting', 'vomit_all', 'green_vomit']],
    en: ['Vomiting with a swollen belly or no stool', 'The bowel may be blocked. Go to a hospital with children’s surgery now, and give nothing by mouth.'],
    bn: ['বমির সঙ্গে পেট ফোলা বা পায়খানা বন্ধ', 'অন্ত্র বন্ধ হয়ে যেতে পারে। শিশু সার্জারি আছে এমন হাসপাতালে এখনই নিন, কিছু খাওয়াবেন না।'],
  },
  {
    id: 'intussusception', level: 'emergency', src: 'convention',
    all: [['stool_blood'], ['crying', 'vomiting', 'vomit_all', 'belly']],
    en: ['Blood in the stool with crying, vomiting or belly pain', 'The bowel may have folded into itself. Go to a hospital with children’s surgery now.'],
    bn: ['পায়খানায় রক্তের সঙ্গে কান্না, বমি বা পেটব্যথা', 'অন্ত্র নিজের ভেতরে ঢুকে যেতে পারে। শিশু সার্জারি আছে এমন হাসপাতালে এখনই নিন।'],
  },
  {
    id: 'ketoacidosis', level: 'emergency', src: 'convention',
    all: [['thirst'], ['vomiting', 'vomit_all', 'sleepy', 'breathing', 'belly', 'weight']],
    en: ['Great thirst with another warning sign', 'This can be new diabetes becoming dangerous. Go to hospital now and ask for a blood sugar test.'],
    bn: ['অতিরিক্ত পিপাসার সঙ্গে আরেকটি বিপদচিহ্ন', 'নতুন ডায়াবেটিস গুরুতর হতে পারে। এখনই হাসপাতালে নিয়ে রক্তে চিনি পরীক্ষা করাতে বলুন।'],
  },
  {
    id: 'newborn_unwell', under: 2, level: 'emergency', src: 'imci',
    all: [['cough', 'vomiting', 'diarrhoea', 'pustules', 'crying', 'cord', 'eyes', 'jaundice'], ['v:temp_lowish', 'v:temp_fever_young', 'v:feeds_few', 'v:feeds_none', 'not_feeding', 'sleepy']],
    en: ['A young baby with more than one sign', 'Under two months, two small signs count as one serious one. Go to hospital now.'],
    bn: ['ছোট শিশুর একাধিক লক্ষণ', '২ মাসের কম বয়সে দুটি ছোট লক্ষণ মিলে একটি বড় বিপদ। এখনই হাসপাতালে নিন।'],
  },
];
