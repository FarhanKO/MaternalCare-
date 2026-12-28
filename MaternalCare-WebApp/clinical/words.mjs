/** What the engine says about readings, in both languages. */
export const fill = (t, vars) => String(t).replace(/\{(\w+)\}/g, (whole, k) => (vars[k] === null || vars[k] === undefined ? '' : String(vars[k])));

const EN = {
  onRecord: 'On your record',
  week: { post: { title: 'Week {week}: well past the due date', text: 'After 42 weeks the placenta works less well. Contact your maternity unit today about bringing on the birth.' } },
  vitals: {
    names: { bp: 'blood pressure', sugar: 'blood sugar', temp: 'temperature', heart: 'pulse', fetal: 'baby’s heartbeat' },
    old: { title: 'Measure again today: {name} {value}', text: 'That was {days} days ago, and it was in the danger range. Measure again today. If it is still there, or you feel unwell, go to hospital.' },
    bp: {
      crisis: { title: 'Blood pressure {value}: dangerously high', text: 'Go to hospital now. Sit quietly and measure once more while someone arranges transport, but do not wait at home for it to come down.' },
      high: { title: 'Blood pressure {value}: high', text: 'Have it checked by a clinician today. Go to hospital now if you have a severe headache, blurred vision, pain under the ribs or trouble breathing.' },
      raised: { title: 'Blood pressure {value}: a little high', text: 'Measure it every day, sitting, same arm.' },
      very_low: { title: 'Blood pressure {value}: dangerously low', text: 'Lie down with your legs raised and have someone take you to hospital now.' },
      low: { title: 'Blood pressure {value}: low', text: 'Lie down, drink some water, and measure again. Be seen today; go now if you are bleeding, faint or have a fever.' },
      lowish: { title: 'Blood pressure {value}: on the low side', text: 'Common in mid-pregnancy. Stand up slowly and drink plenty.' },
    },
    sugar: {
      very_low: { title: 'Blood sugar {value} mg/dL: dangerously low', text: 'Take three teaspoons of sugar in water now and test again in 15 minutes. Go to hospital if it does not rise, or if she is drowsy. Nothing by mouth if she cannot swallow.' },
      low: { title: 'Blood sugar {value} mg/dL: low', text: 'Take three teaspoons of sugar in water now, test again in 15 minutes, then eat a snack. Tell your doctor today.' },
      crisis: { title: 'Blood sugar {value} mg/dL: dangerously high', text: 'Go to hospital now. Drink water, and do not stop insulin.' },
      very_high: { title: 'Blood sugar {value} mg/dL: very high', text: 'See a doctor today. Go to hospital now with vomiting, belly pain, fast breathing or drowsiness.' },
      high: { title: 'Blood sugar {value} mg/dL: diabetic range', text: 'Tell your doctor today. A fasting level like this needs treatment, not only diet. If you had eaten before this test, test again before breakfast tomorrow.' },
      raised: { title: 'Blood sugar {value} mg/dL: above target', text: 'Show it to your doctor this week. If you had eaten before this test, test again before breakfast first. Walk for ten minutes after meals and leave out sweet drinks.' },
    },
    temp: {
      very_low: { title: 'Temperature {value} °C: dangerously low', text: 'Measure again. If it is still below 35, go to hospital now and keep warm on the way.' },
      low: { title: 'Temperature {value} °C: low', text: 'A serious infection can lower the temperature. Measure again, and be seen today.' },
      high_fever: { title: 'Temperature {value} °C: very high fever', text: 'Go to hospital now. Paracetamol and fluids on the way; no ibuprofen or aspirin.' },
      fever: { title: 'Temperature {value} °C: fever', text: 'Contact your doctor today. Paracetamol and fluids only: no ibuprofen, diclofenac or aspirin, because it could be dengue.' },
      raised: { title: 'Temperature {value} °C: slightly raised', text: 'Rest, drink, and measure again in four hours.' },
    },
    heart: {
      very_low: { title: 'Pulse {value}: dangerously slow', text: 'Count it again for a full minute. If it is still below 40, go to hospital now.' },
      low: { title: 'Pulse {value}: slow', text: 'Count it again for a full minute and be seen today.' },
      very_high: { title: 'Pulse {value}: dangerously fast', text: 'Sit down and count again after ten minutes. If it is still above 130, go to hospital now.' },
      high: { title: 'Pulse {value}: fast', text: 'Sit down and count again after ten minutes. If it is still above 120, be seen today.' },
      raised: { title: 'Pulse {value}: a little fast', text: 'Rest, drink some water and count it again.' },
    },
    fetal: {
      very_low: { title: 'Baby’s heartbeat {value}: too slow', text: 'It may be your own pulse, but that must be checked. Go to your maternity unit now.' },
      very_high: { title: 'Baby’s heartbeat {value}: too fast', text: 'Go to your maternity unit now.' },
      high: { title: 'Baby’s heartbeat {value}: fast', text: 'Listen again after 15 minutes of rest. If it is still above 160, be seen today.' },
    },
  },
  child: {
    temp: {
      low: { title: 'Temperature {value} °C: too cold', text: 'Hold the baby skin to skin with a cap on, and go to hospital now. A seriously ill baby can be cold instead of hot.' },
      lowish: { title: 'Temperature {value} °C: a little cold', text: 'Skin to skin with a cap on, feed, and measure again in one hour. Go to hospital if it is not above 36.5.' },
      very_high: { title: 'Temperature {value} °C: dangerously high', text: 'Go to hospital now, giving fluids on the way.' },
      fever_young: { title: 'Temperature {value} °C at this age: go to hospital', text: 'In a baby this young, a fever is treated in hospital. Go now, even if the baby looks well.' },
      fever_high: { title: 'Temperature {value} °C: high fever', text: 'Give fluids often and have the child seen today. Go now if drowsy, not drinking, breathing fast, or with a rash.' },
      fever: { title: 'Temperature {value} °C: fever', text: 'Give fluids often. See a doctor if it lasts three days, or today if the child is under six months. No ibuprofen or aspirin while dengue is possible.' },
      warm: { title: 'Temperature {value} °C: slightly warm', text: 'Remove a layer, offer a feed, and measure again in an hour.' },
    },
    feeds: {
      none: { title: 'No feeds in 24 hours', text: 'A baby who takes nothing needs a hospital. Go now.' },
      few: { title: '{value} feeds in 24 hours: too few', text: 'A young baby needs 8 or more. Wake them to feed and have them seen today.' },
      sofar: { title: '{value} feeds so far today', text: 'A young baby needs 8 or more in 24 hours, so offer the breast every two to three hours. Be seen today if the baby is not interested or is hard to wake.' },
      fewish: { title: '{value} feeds in 24 hours: a little low', text: 'Aim for 8 to 12. Offer the breast every two to three hours, at night too.' },
    },
    wetNappies: {
      none: { title: 'No wet nappy in 24 hours', text: 'This is serious dehydration until proven otherwise. Go to hospital now, feeding on the way.' },
      sofar: { title: '{value} wet nappies so far today', text: 'Keep counting. If eight hours pass with none, or the child is drowsy or not drinking, go to hospital now.' },
      few: { title: '{value} wet nappies in 24 hours: too few', text: 'Give extra feeds or fluids and have the child seen today.' },
    },
    breaths: {
      fast: { title: '{value} breaths a minute: too fast', text: 'Fast breathing for this age can be pneumonia. Go to hospital now.' },
      slow: { title: '{value} breaths a minute: too slow', text: 'Count again for a full minute. If it is still under 30, go to hospital now.' },
    },
  },
};

const BN = {
  onRecord: 'আপনার রেকর্ডে আছে',
  week: { post: { title: '{week} সপ্তাহ: নির্ধারিত তারিখ অনেক আগে পেরিয়েছে', text: '৪২ সপ্তাহের পর গর্ভফুল ভালো কাজ করে না। প্রসব শুরু করানোর বিষয়ে আজই মাতৃসেবা কেন্দ্রে যোগাযোগ করুন।' } },
  vitals: {
    names: { bp: 'রক্তচাপ', sugar: 'রক্তে চিনি', temp: 'তাপমাত্রা', heart: 'নাড়ির গতি', fetal: 'বাচ্চার হৃৎস্পন্দন' },
    old: { title: 'আজ আবার মাপুন: {name} {value}', text: '{days} দিন আগের এই মাপ বিপজ্জনক ছিল। আজই আবার মাপুন। এখনও এমন থাকলে বা খারাপ লাগলে হাসপাতালে যান।' },
    bp: {
      crisis: { title: 'রক্তচাপ {value}: বিপজ্জনকভাবে বেশি', text: 'এখনই হাসপাতালে যান। গাড়ির ব্যবস্থা হতে হতে চুপচাপ বসে আরেকবার মাপুন, কিন্তু কমার অপেক্ষায় বাড়িতে থাকবেন না।' },
      high: { title: 'রক্তচাপ {value}: বেশি', text: 'আজই ডাক্তার দেখান। তীব্র মাথাব্যথা, চোখে ঝাপসা, পাঁজরের নিচে ব্যথা বা শ্বাসকষ্ট হলে এখনই হাসপাতালে যান।' },
      raised: { title: 'রক্তচাপ {value}: একটু বেশি', text: 'প্রতিদিন বসে একই হাতে মাপুন।' },
      very_low: { title: 'রক্তচাপ {value}: বিপজ্জনকভাবে কম', text: 'পা উঁচু করে শুয়ে পড়ুন, কাউকে সঙ্গে নিয়ে এখনই হাসপাতালে যান।' },
      low: { title: 'রক্তচাপ {value}: কম', text: 'শুয়ে পানি খান, আবার মাপুন। আজই দেখান; রক্তপাত, মাথা ঘোরা বা জ্বর থাকলে এখনই যান।' },
      lowish: { title: 'রক্তচাপ {value}: একটু কম', text: 'গর্ভের মাঝামাঝি এমন হয়। ধীরে উঠুন, বেশি পানি খান।' },
    },
    sugar: {
      very_low: { title: 'রক্তে চিনি {value} mg/dL: বিপজ্জনকভাবে কম', text: 'এখনই পানিতে ৩ চা-চামচ চিনি খান, ১৫ মিনিট পর আবার মাপুন। না বাড়লে বা ঝিমুনি এলে হাসপাতালে যান। গিলতে না পারলে মুখে কিছু দেবেন না।' },
      low: { title: 'রক্তে চিনি {value} mg/dL: কম', text: 'এখনই পানিতে ৩ চা-চামচ চিনি খান, ১৫ মিনিট পর আবার মাপুন, তারপর কিছু খান। আজই ডাক্তারকে জানান।' },
      crisis: { title: 'রক্তে চিনি {value} mg/dL: বিপজ্জনকভাবে বেশি', text: 'এখনই হাসপাতালে যান। পানি খান, ইনসুলিন বন্ধ করবেন না।' },
      very_high: { title: 'রক্তে চিনি {value} mg/dL: খুব বেশি', text: 'আজই ডাক্তার দেখান। বমি, পেটব্যথা, দ্রুত শ্বাস বা ঝিমুনি থাকলে এখনই হাসপাতালে যান।' },
      high: { title: 'রক্তে চিনি {value} mg/dL: ডায়াবেটিসের মাত্রা', text: 'আজই ডাক্তারকে জানান। খালি পেটে এত থাকলে শুধু খাবার নিয়ন্ত্রণে হয় না, চিকিৎসা লাগে। খাওয়ার পর মেপে থাকলে কাল সকালে খালি পেটে আবার মাপুন।' },
      raised: { title: 'রক্তে চিনি {value} mg/dL: লক্ষ্যের চেয়ে বেশি', text: 'এই সপ্তাহে ডাক্তারকে দেখান। খাওয়ার পর মেপে থাকলে আগে খালি পেটে আবার মাপুন। খাওয়ার পর ১০ মিনিট হাঁটুন, মিষ্টি পানীয় বাদ দিন।' },
    },
    temp: {
      very_low: { title: 'তাপমাত্রা {value} °C: বিপজ্জনকভাবে কম', text: 'আবার মাপুন। তখনও ৩৫-এর নিচে হলে গরম থেকে এখনই হাসপাতালে যান।' },
      low: { title: 'তাপমাত্রা {value} °C: কম', text: 'গুরুতর সংক্রমণে তাপমাত্রা কমতে পারে। আবার মাপুন, আজই দেখান।' },
      high_fever: { title: 'তাপমাত্রা {value} °C: খুব বেশি জ্বর', text: 'এখনই হাসপাতালে যান। পথে প্যারাসিটামল ও তরল খান; আইবুপ্রোফেন বা অ্যাসপিরিন নয়।' },
      fever: { title: 'তাপমাত্রা {value} °C: জ্বর', text: 'আজই ডাক্তারকে জানান। শুধু প্যারাসিটামল ও তরল খান; ডেঙ্গু হতে পারে, তাই আইবুপ্রোফেন, ডাইক্লোফেনাক বা অ্যাসপিরিন নয়।' },
      raised: { title: 'তাপমাত্রা {value} °C: সামান্য বেশি', text: 'বিশ্রাম নিন, পানি খান, ৪ ঘণ্টা পর আবার মাপুন।' },
    },
    heart: {
      very_low: { title: 'নাড়ি {value}: বিপজ্জনকভাবে ধীর', text: 'পুরো এক মিনিট আবার গুনুন। তখনও ৪০-এর নিচে হলে এখনই হাসপাতালে যান।' },
      low: { title: 'নাড়ি {value}: ধীর', text: 'পুরো এক মিনিট আবার গুনুন, আজই দেখান।' },
      very_high: { title: 'নাড়ি {value}: বিপজ্জনকভাবে দ্রুত', text: 'বসে ১০ মিনিট পর আবার গুনুন। তখনও ১৩০-এর বেশি হলে এখনই হাসপাতালে যান।' },
      high: { title: 'নাড়ি {value}: দ্রুত', text: 'বসে ১০ মিনিট পর আবার গুনুন। তখনও ১২০-এর বেশি হলে আজই দেখান।' },
      raised: { title: 'নাড়ি {value}: একটু দ্রুত', text: 'বিশ্রাম নিন, পানি খান, আবার গুনুন।' },
    },
    fetal: {
      very_low: { title: 'বাচ্চার হৃৎস্পন্দন {value}: খুব ধীর', text: 'এটি আপনার নিজের নাড়ি হতে পারে, কিন্তু নিশ্চিত হওয়া দরকার। এখনই মাতৃসেবা কেন্দ্রে যান।' },
      very_high: { title: 'বাচ্চার হৃৎস্পন্দন {value}: খুব দ্রুত', text: 'এখনই মাতৃসেবা কেন্দ্রে যান।' },
      high: { title: 'বাচ্চার হৃৎস্পন্দন {value}: দ্রুত', text: '১৫ মিনিট বিশ্রামের পর আবার শুনুন। তখনও ১৬০-এর বেশি হলে আজই দেখান।' },
    },
  },
  child: {
    temp: {
      low: { title: 'তাপমাত্রা {value} °C: শরীর বেশি ঠান্ডা', text: 'টুপি পরিয়ে বুকের চামড়ার সঙ্গে লাগিয়ে এখনই হাসপাতালে নিন। খুব অসুস্থ শিশুর শরীর গরম না হয়ে ঠান্ডাও হতে পারে।' },
      lowish: { title: 'তাপমাত্রা {value} °C: একটু ঠান্ডা', text: 'টুপি পরিয়ে বুকে জড়িয়ে রাখুন, দুধ দিন, ১ ঘণ্টা পর মাপুন। ৩৬.৫-এর ওপরে না উঠলে হাসপাতালে নিন।' },
      very_high: { title: 'তাপমাত্রা {value} °C: বিপজ্জনকভাবে বেশি', text: 'তরল দিতে দিতে এখনই হাসপাতালে নিন।' },
      fever_young: { title: 'এই বয়সে তাপমাত্রা {value} °C: হাসপাতালে নিন', text: 'এত ছোট শিশুর জ্বরের চিকিৎসা হাসপাতালে হয়। ভালো দেখালেও এখনই নিন।' },
      fever_high: { title: 'তাপমাত্রা {value} °C: বেশি জ্বর', text: 'বারবার তরল দিন, আজই দেখান। ঝিমুনি, না খাওয়া, দ্রুত শ্বাস বা দাগ থাকলে এখনই নিন।' },
      fever: { title: 'তাপমাত্রা {value} °C: জ্বর', text: 'বারবার তরল দিন। ৩ দিন থাকলে, বা ৬ মাসের কম হলে আজই দেখান। ডেঙ্গু হতে পারে, তাই আইবুপ্রোফেন বা অ্যাসপিরিন নয়।' },
      warm: { title: 'তাপমাত্রা {value} °C: সামান্য গরম', text: 'একটি কাপড় কমান, দুধ দিন, ১ ঘণ্টা পর মাপুন।' },
    },
    feeds: {
      sofar: { title: 'আজ এ পর্যন্ত {value} বার খেয়েছে', text: 'ছোট শিশুর ২৪ ঘণ্টায় ৮ বার বা বেশি খাওয়া দরকার, তাই দুই-তিন ঘণ্টা পরপর বুকের দুধ দিন। খেতে না চাইলে বা জাগাতে কষ্ট হলে আজই দেখান।' },
      none: { title: '২৪ ঘণ্টায় একবারও খায়নি', text: 'কিছুই না খেলে হাসপাতাল দরকার। এখনই নিন।' },
      few: { title: '২৪ ঘণ্টায় {value} বার খেয়েছে: খুব কম', text: 'ছোট শিশুর ৮ বার বা বেশি দরকার। জাগিয়ে খাওয়ান, আজই দেখান।' },
      fewish: { title: '২৪ ঘণ্টায় {value} বার খেয়েছে: একটু কম', text: '৮ থেকে ১২ বার লক্ষ্য রাখুন। রাতেও ২–৩ ঘণ্টা পরপর দুধ দিন।' },
    },
    wetNappies: {
      sofar: { title: 'আজ এ পর্যন্ত {value} বার প্রস্রাব করেছে', text: 'গুনতে থাকুন। আট ঘণ্টা একবারও না করলে, অথবা ঝিমিয়ে থাকলে বা কিছু না খেলে এখনই হাসপাতালে যান।' },
      none: { title: '২৪ ঘণ্টায় একবারও প্রস্রাব করেনি', text: 'তীব্র পানিশূন্যতা হতে পারে। খাওয়াতে খাওয়াতে এখনই হাসপাতালে নিন।' },
      few: { title: '২৪ ঘণ্টায় {value} বার প্রস্রাব: খুব কম', text: 'বেশি করে দুধ বা তরল দিন, আজই দেখান।' },
    },
    breaths: {
      fast: { title: 'মিনিটে {value} বার শ্বাস: খুব দ্রুত', text: 'এই বয়সে এত দ্রুত শ্বাস নিউমোনিয়া হতে পারে। এখনই হাসপাতালে নিন।' },
      slow: { title: 'মিনিটে {value} বার শ্বাস: খুব ধীর', text: 'পুরো এক মিনিট আবার গুনুন। তখনও ৩০-এর কম হলে এখনই হাসপাতালে নিন।' },
    },
  },
};

export const words = (lang) => (lang === 'bn' ? BN : EN);
