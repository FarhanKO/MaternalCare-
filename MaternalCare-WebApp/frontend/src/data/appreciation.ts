import type { MessageIcon } from '@/data/sweetMessages';

/**
 * Appreciation notes: the warm, emoji-led messages shown in the "A note for
 * you" popup and on the home-screen widgets.
 *
 * Each one is written for a moment: a pregnancy milestone, a child's new
 * milestone, today's weather, a reading that needs care, a hard symptom
 * day, or just an ordinary day. lib/appreciation.ts decides which apply.
 *
 * Rules for writing them:
 *   warm and specific, never saccharine; one or two short sentences;
 *   never medical advice beyond what the app already says elsewhere, and
 *   when something needs a clinician, say so plainly ("call your doctor");
 *   every line in English and Bangla (respectful আপনি form);
 *   {name}, {week}, {temp} and {milestone} are filled in at show time.
 */

export type NoteKind = 'milestone' | 'care' | 'weather' | 'everyday';

/** Picks the card's colours. */
export type NoteTone = 'celebrate' | 'gentle' | 'urgent' | 'sunny' | 'rain' | 'cool' | 'calm';

export interface Bi { en: string; bn: string }

export interface NoteTemplate {
  id: string;
  kind: NoteKind;
  tone: NoteTone;
  emoji: string;
  /** a few extra emoji that float around the card */
  sparkles: string[];
  /** the widget draws vector icons, not emoji, beside its message line */
  icon: MessageIcon;
  title: Bi;
  text: Bi;
}

const n = (t: NoteTemplate) => t;

/* --------------------------------------------------- pregnancy milestones */

/** Shown through the week named. */
export const WEEK_MILESTONES: Record<number, NoteTemplate> = {
  8: n({
    id: 'wk8', kind: 'milestone', tone: 'celebrate', emoji: '💓', sparkles: ['✨', '💗', '🌸'], icon: 'heart',
    title: { en: 'A tiny, steady heartbeat', bn: 'ছোট্ট একটি হৃদস্পন্দন' },
    text: {
      en: 'Week 8. Your baby’s heart is beating away, and you are already doing so much right, {name}.',
      bn: '৮ সপ্তাহ। আপনার বাবুর ছোট্ট হৃদয় এখন নিয়ম করে স্পন্দিত হচ্ছে — {name}, আপনি এর মধ্যেই অনেক কিছু ঠিকঠাক করছেন।',
    },
  }),
  12: n({
    id: 'wk12', kind: 'milestone', tone: 'celebrate', emoji: '🌱', sparkles: ['🎉', '✨', '💐'], icon: 'leaf',
    title: { en: 'First trimester, nearly done!', bn: 'প্রথম ত্রৈমাসিক প্রায় শেষ!' },
    text: {
      en: 'For many mothers this is the hardest stretch, and you came through it. Be proud of yourself today.',
      bn: 'অনেক মায়ের কাছে এই সময়টাই সবচেয়ে কঠিন — আর আপনি তা পার করে এসেছেন। আজ নিজেকে নিয়ে গর্ব করুন।',
    },
  }),
  14: n({
    id: 'wk14', kind: 'milestone', tone: 'sunny', emoji: '☀️', sparkles: ['🌼', '✨', '💛'], icon: 'sun',
    title: { en: 'Hello, second trimester', bn: 'স্বাগতম, দ্বিতীয় ত্রৈমাসিক' },
    text: {
      en: 'Many mothers find a little more energy now. Enjoy the lighter days, {name}. You have earned them.',
      bn: 'এই সময়ে অনেক মা একটু বেশি শক্তি পান। হালকা দিনগুলো উপভোগ করুন, {name} — এগুলো আপনার প্রাপ্য।',
    },
  }),
  20: n({
    id: 'wk20', kind: 'milestone', tone: 'celebrate', emoji: '🎉', sparkles: ['🎊', '💖', '⭐'], icon: 'sparkles',
    title: { en: 'Halfway there!', bn: 'অর্ধেক পথ পেরিয়ে এলেন!' },
    text: {
      en: 'Twenty weeks of carrying, caring and growing. Look how far you have come, {name}.',
      bn: 'বিশ সপ্তাহ ধরে বহন করা, যত্ন নেওয়া আর বেড়ে ওঠা। দেখুন তো {name}, কতটা পথ এসেছেন!',
    },
  }),
  24: n({
    id: 'wk24', kind: 'milestone', tone: 'celebrate', emoji: '🌸', sparkles: ['✨', '💕', '🌷'], icon: 'heart',
    title: { en: 'Week 24, a big step', bn: '২৪ সপ্তাহ — বড় একটি ধাপ' },
    text: {
      en: 'Your baby is growing stronger every day, and so are you.',
      bn: 'আপনার বাবু প্রতিদিন আরও শক্তিশালী হচ্ছে — আর আপনিও।',
    },
  }),
  28: n({
    id: 'wk28', kind: 'milestone', tone: 'calm', emoji: '🌙', sparkles: ['⭐', '✨', '💜'], icon: 'moon',
    title: { en: 'The third trimester begins', bn: 'তৃতীয় ত্রৈমাসিক শুরু হলো' },
    text: {
      en: 'The final chapter starts now. Rest often. You are doing beautifully.',
      bn: 'শেষ অধ্যায়ের শুরু। বেশি বেশি বিশ্রাম নিন — আপনি অসাধারণ করছেন।',
    },
  }),
  32: n({
    id: 'wk32', kind: 'milestone', tone: 'celebrate', emoji: '🧸', sparkles: ['💗', '✨', '🍼'], icon: 'heart',
    title: { en: 'About eight weeks to go', bn: 'আর মাত্র আট সপ্তাহের মতো' },
    text: {
      en: 'Your baby is practising breathing and putting on weight. Your body is doing amazing work.',
      bn: 'বাবু এখন শ্বাস নেওয়ার অনুশীলন করছে আর ওজন বাড়াচ্ছে। আপনার শরীর এক বিস্ময়কর কাজ করে চলেছে।',
    },
  }),
  36: n({
    id: 'wk36', kind: 'milestone', tone: 'gentle', emoji: '🎒', sparkles: ['💐', '✨', '💖'], icon: 'sparkles',
    title: { en: 'Almost ready', bn: 'প্রায় প্রস্তুত' },
    text: {
      en: 'The countdown is on. Whatever is left on your list can wait. You matter most.',
      bn: 'গণনা শুরু হয়ে গেছে। তালিকার বাকি কাজগুলো অপেক্ষা করতে পারে — আপনিই সবচেয়ে গুরুত্বপূর্ণ।',
    },
  }),
  37: n({
    id: 'wk37', kind: 'milestone', tone: 'celebrate', emoji: '🏅', sparkles: ['🎉', '🌟', '💝'], icon: 'sparkles',
    title: { en: 'Full term!', bn: 'পূর্ণ মেয়াদ!' },
    text: {
      en: 'Your baby can arrive whenever they are ready. What a journey, {name}. We are so proud of you.',
      bn: 'বাবু এখন যেকোনো দিন আসতে পারে। কী অসাধারণ এক যাত্রা, {name} — আপনাকে নিয়ে আমরা গর্বিত।',
    },
  }),
  40: n({
    id: 'wk40', kind: 'milestone', tone: 'celebrate', emoji: '👶', sparkles: ['💖', '🌟', '🎀'], icon: 'heart',
    title: { en: 'Your due week', bn: 'আপনার প্রসবের সপ্তাহ' },
    text: {
      en: 'Any day now. Breathe, rest and trust yourself. You were made for this moment.',
      bn: 'এখন যেকোনো দিন। শ্বাস নিন, বিশ্রাম নিন, নিজের ওপর ভরসা রাখুন — এই মুহূর্তের জন্যই আপনি তৈরি।',
    },
  }),
};

/** A child milestone she ticked off in the last week. */
export const CHILD_MILESTONE = n({
  id: 'child', kind: 'milestone', tone: 'celebrate', emoji: '🌟', sparkles: ['🎉', '👣', '💛'], icon: 'sparkles',
  title: { en: 'A new milestone: {milestone}!', bn: 'নতুন মাইলফলক: {milestone}!' },
  text: {
    en: 'Your little one did it. Every step forward is something your love helped build.',
    bn: 'আপনার ছোট্ট সোনামণি পেরেছে! প্রতিটি এগিয়ে যাওয়া আপনার ভালোবাসারই ফসল।',
  },
});

/* ------------------------------------------------------------- weather */

export type WeatherCondition = 'hot' | 'humid' | 'rain' | 'storm' | 'cold' | 'fog' | 'clear' | 'cloudy';

export const WEATHER_NOTES: Record<WeatherCondition, NoteTemplate[]> = {
  hot: [
    n({
      id: 'hot1', kind: 'weather', tone: 'sunny', emoji: '🌞', sparkles: ['💧', '🍉', '🌴'], icon: 'droplet',
      title: { en: 'A hot one today: {temp}°C', bn: 'আজ বেশ গরম — {temp}°C' },
      text: {
        en: 'Keep water within reach, rest in the shade and take it slow. Your comfort comes first.',
        bn: 'হাতের কাছে পানি রাখুন, ছায়ায় বিশ্রাম নিন, ধীরে চলুন। আপনার আরামটাই আগে।',
      },
    }),
    n({
      id: 'hot2', kind: 'weather', tone: 'sunny', emoji: '🍉', sparkles: ['🧊', '💦', '☀️'], icon: 'droplet',
      title: { en: 'Stay cool, {name}', bn: 'ঠান্ডা থাকুন, {name}' },
      text: {
        en: 'Light cotton clothes, a damp cloth on your neck and plenty of fluids. Small things, big relief.',
        bn: 'হালকা সুতির কাপড়, ঘাড়ে ভেজা কাপড় আর প্রচুর পানি — ছোট্ট কাজ, বড় স্বস্তি।',
      },
    }),
  ],
  humid: [
    n({
      id: 'humid1', kind: 'weather', tone: 'sunny', emoji: '💦', sparkles: ['🌿', '💧', '🍃'], icon: 'droplet',
      title: { en: 'Sticky, humid weather', bn: 'ভ্যাপসা, আর্দ্র আবহাওয়া' },
      text: {
        en: 'Sip water often and rest where the air moves. Feeling slower today is completely okay.',
        bn: 'বারবার একটু একটু পানি পান করুন, বাতাস চলাচল করে এমন জায়গায় বিশ্রাম নিন। আজ একটু ধীর লাগলে তাতে কোনো সমস্যা নেই।',
      },
    }),
  ],
  rain: [
    n({
      id: 'rain1', kind: 'weather', tone: 'rain', emoji: '🌧️', sparkles: ['☔', '💧', '🍵'], icon: 'moon',
      title: { en: 'A cosy, rainy day', bn: 'বৃষ্টিভেজা আরামের দিন' },
      text: {
        en: 'A good day to rest with something warm. Walk carefully on wet floors and steps.',
        bn: 'গরম কিছু হাতে নিয়ে বিশ্রামের জন্য দারুণ দিন। ভেজা মেঝে আর সিঁড়িতে সাবধানে হাঁটুন।',
      },
    }),
    n({
      id: 'rain2', kind: 'weather', tone: 'rain', emoji: '☔', sparkles: ['🌧️', '🫖', '💙'], icon: 'heart',
      title: { en: 'Let it rain', bn: 'বৃষ্টি ঝরুক' },
      text: {
        en: 'Listen to the rain, put your feet up and let the day be slow.',
        bn: 'বৃষ্টির শব্দ শুনুন, পা তুলে বসুন — দিনটা ধীরে চলুক।',
      },
    }),
  ],
  storm: [
    n({
      id: 'storm1', kind: 'weather', tone: 'rain', emoji: '⛈️', sparkles: ['🏠', '🔦', '💙'], icon: 'heart',
      title: { en: 'Stormy out there', bn: 'বাইরে ঝড়ো আবহাওয়া' },
      text: {
        en: 'Stay indoors if you can, keep your phone charged and stay close to the people who help you.',
        bn: 'সম্ভব হলে ঘরে থাকুন, ফোনে চার্জ রাখুন, আর যাঁরা আপনাকে সাহায্য করেন তাঁদের কাছাকাছি থাকুন।',
      },
    }),
  ],
  cold: [
    n({
      id: 'cold1', kind: 'weather', tone: 'cool', emoji: '🧣', sparkles: ['☕', '❄️', '🤍'], icon: 'heart',
      title: { en: 'Chilly today: {temp}°C', bn: 'আজ বেশ ঠান্ডা — {temp}°C' },
      text: {
        en: 'Wrap up warm, keep your feet cosy and have a warm drink. Your body is working hard, so keep it comfortable.',
        bn: 'গরম কাপড় পরুন, পা উষ্ণ রাখুন, আর গরম কিছু পান করুন। আপনার শরীর অনেক পরিশ্রম করছে — তাকে আরামে রাখুন।',
      },
    }),
  ],
  fog: [
    n({
      id: 'fog1', kind: 'weather', tone: 'cool', emoji: '🌫️', sparkles: ['🤍', '☕', '✨'], icon: 'wind',
      title: { en: 'A foggy day', bn: 'কুয়াশাঘেরা দিন' },
      text: {
        en: 'Take extra care if you go out. There is no rush today.',
        bn: 'বাইরে গেলে একটু বেশি সাবধান থাকুন। আজ কোনো তাড়া নেই।',
      },
    }),
  ],
  clear: [
    n({
      id: 'clear1', kind: 'weather', tone: 'sunny', emoji: '🌤️', sparkles: ['🌼', '🦋', '✨'], icon: 'sun',
      title: { en: 'A lovely day outside', bn: 'বাইরে চমৎকার একটি দিন' },
      text: {
        en: 'If you feel up to it, a short walk in the fresh air can lift the whole day.',
        bn: 'ভালো লাগলে খোলা বাতাসে একটু হেঁটে আসুন — পুরো দিনটাই ভালো হয়ে যেতে পারে।',
      },
    }),
  ],
  cloudy: [
    n({
      id: 'cloudy1', kind: 'weather', tone: 'calm', emoji: '☁️', sparkles: ['🍃', '🤍', '✨'], icon: 'wind',
      title: { en: 'A calm, cloudy day', bn: 'শান্ত, মেঘলা দিন' },
      text: {
        en: 'A gentle day for gentle plans. Rest, stretch and be kind to yourself.',
        bn: 'নরম দিনে নরম পরিকল্পনা। বিশ্রাম নিন, হালকা স্ট্রেচ করুন, নিজের প্রতি সদয় থাকুন।',
      },
    }),
  ],
};

/* --------------------------------------------- readings and symptoms */

/** Something today needs a doctor: warm, and plain about what to do. */
export const URGENT_CARE = n({
  id: 'urgent', kind: 'care', tone: 'urgent', emoji: '🤍', sparkles: ['🫶', '💗', '🌿'], icon: 'heart',
  title: { en: 'We are right here with you', bn: 'আমরা আপনার পাশেই আছি' },
  text: {
    en: 'Something today needs a doctor’s attention. Please follow the steps on your screen and contact your doctor or call for help now. You did the right thing by checking.',
    bn: 'আজকের কিছু তথ্য ডাক্তারের নজরে আনা দরকার। স্ক্রিনে দেখানো পদক্ষেপগুলো অনুসরণ করুন এবং এখনই আপনার ডাক্তারের সাথে যোগাযোগ করুন বা সাহায্যের জন্য কল করুন। পরীক্ষা করে আপনি ঠিক কাজটিই করেছেন।',
  },
});

/** A reading in the warning band, keyed by the metric the server names. */
export const VITAL_NOTES: { match: RegExp; note: NoteTemplate }[] = [
  {
    match: /BP|pressure/i,
    note: n({
      id: 'bp', kind: 'care', tone: 'gentle', emoji: '🌿', sparkles: ['🫖', '💚', '🛋️'], icon: 'leaf',
      title: { en: 'Your blood pressure needs watching', bn: 'রক্তচাপের দিকে খেয়াল রাখুন' },
      text: {
        en: 'Well done for checking. Sit quietly for five minutes, measure again, and show both numbers to a health worker this week. A headache, blurred sight or swelling with it: be seen today.',
        bn: 'মাপার জন্য ধন্যবাদ। পাঁচ মিনিট চুপচাপ বসে আবার মাপুন, দুটো মাপই এই সপ্তাহে স্বাস্থ্যকর্মীকে দেখান। সঙ্গে মাথাব্যথা, ঝাপসা দেখা বা ফোলা থাকলে আজই দেখান।',
      },
    }),
  },
  {
    match: /glucose|sugar/i,
    note: n({
      id: 'sugar', kind: 'care', tone: 'gentle', emoji: '🍎', sparkles: ['🥗', '💚', '✨'], icon: 'leaf',
      title: { en: 'Your blood sugar needs a little care', bn: 'রক্তে শর্করার দিকে একটু খেয়াল' },
      text: {
        en: 'Thank you for keeping track. Choose balanced meals today and share this reading at your next visit.',
        bn: 'নিয়মিত খেয়াল রাখার জন্য ধন্যবাদ। আজ সুষম খাবার বেছে নিন, আর পরের ভিজিটে এই রিডিংটি ডাক্তারকে দেখান।',
      },
    }),
  },
  {
    match: /temperature/i,
    note: n({
      id: 'temp', kind: 'care', tone: 'gentle', emoji: '🌡️', sparkles: ['💧', '🛏️', '🤍'], icon: 'droplet',
      title: { en: 'Your temperature needs a second look', bn: 'তাপমাত্রা আরেকবার মাপুন' },
      text: {
        en: 'Rest, drink plenty and check your temperature again soon. If it reaches 38°C, be seen the same day.',
        bn: 'বিশ্রাম নিন, বেশি করে পানি পান করুন, একটু পরে আবার তাপমাত্রা মাপুন। ৩৮°C ছুঁলে সেদিনই ডাক্তার দেখান।',
      },
    }),
  },
];

/** Any other reading outside the usual band. */
export const VITAL_GENERIC = n({
  id: 'vitals', kind: 'care', tone: 'gentle', emoji: '🌿', sparkles: ['💚', '🫶', '✨'], icon: 'leaf',
  title: { en: 'A reading needs a little care', bn: 'একটি রিডিংয়ে একটু খেয়াল দরকার' },
  text: {
    en: 'Thank you for checking. Take it easy today and follow the advice on your screen.',
    bn: 'মাপার জন্য ধন্যবাদ। আজ একটু ধীরে চলুন, আর স্ক্রিনের পরামর্শগুলো মেনে চলুন।',
  },
});

/** A hard but not urgent symptom day, keyed by the symptom's label. */
export const SYMPTOM_NOTES: { match: RegExp; note: NoteTemplate }[] = [
  {
    match: /nausea|vomit/i,
    note: n({
      id: 'nausea', kind: 'care', tone: 'gentle', emoji: '🍋', sparkles: ['🫚', '💧', '🤍'], icon: 'leaf',
      title: { en: 'Nausea is no fun', bn: 'বমি বমি ভাব সত্যিই কষ্টের' },
      text: {
        en: 'Small, frequent snacks and sips of water or ginger tea may help. If you cannot keep fluids down, call your doctor.',
        bn: 'অল্প অল্প করে বারবার খাবার আর একটু একটু পানি বা আদা-চা উপকার দিতে পারে। কিছুই পেটে না থাকলে ডাক্তারকে ফোন করুন।',
      },
    }),
  },
  {
    match: /headache/i,
    note: n({
      id: 'headache', kind: 'care', tone: 'gentle', emoji: '💆', sparkles: ['🌙', '💧', '🤍'], icon: 'moon',
      title: { en: 'Go easy on yourself', bn: 'নিজের প্রতি একটু নরম হোন' },
      text: {
        en: 'Rest in a dark, quiet room and drink some water. If the headache is severe or your vision changes, call your doctor.',
        bn: 'অন্ধকার, শান্ত ঘরে বিশ্রাম নিন আর একটু পানি পান করুন। মাথাব্যথা তীব্র হলে বা চোখে ঝাপসা দেখলে ডাক্তারকে ফোন করুন।',
      },
    }),
  },
  {
    match: /back/i,
    note: n({
      id: 'back', kind: 'care', tone: 'gentle', emoji: '🛋️', sparkles: ['🔥', '🧘', '💗'], icon: 'heart',
      title: { en: 'Your back is working hard', bn: 'আপনার পিঠ অনেক পরিশ্রম করছে' },
      text: {
        en: 'A warm compress, a pillow between your knees and gentle stretches can help. You are carrying so much love.',
        bn: 'গরম সেঁক, দুই হাঁটুর মাঝে একটি বালিশ আর হালকা স্ট্রেচ আরাম দিতে পারে। আপনি তো এত ভালোবাসা বহন করছেন!',
      },
    }),
  },
  {
    match: /sleep|fatigue|tired/i,
    note: n({
      id: 'rest', kind: 'care', tone: 'calm', emoji: '😴', sparkles: ['🌙', '⭐', '🛏️'], icon: 'moon',
      title: { en: 'Rest is your superpower', bn: 'বিশ্রামই আপনার শক্তি' },
      text: {
        en: 'Tired days are allowed. Nap if you can, and let someone else help today.',
        bn: 'ক্লান্ত দিন থাকতেই পারে। পারলে একটু ঘুমিয়ে নিন, আর আজ অন্য কাউকে সাহায্য করতে দিন।',
      },
    }),
  },
  {
    match: /mood|anxiety/i,
    note: n({
      id: 'mind', kind: 'care', tone: 'calm', emoji: '🌷', sparkles: ['🫂', '💜', '✨'], icon: 'heart',
      title: { en: 'Your feelings matter', bn: 'আপনার অনুভূতির মূল্য আছে' },
      text: {
        en: 'It is okay not to feel okay. Talk to someone you trust, and if the feeling stays, your doctor can help too. You are not alone.',
        bn: 'ভালো না লাগাটাও স্বাভাবিক। বিশ্বস্ত কারও সাথে কথা বলুন; অনুভূতিটা থেকে গেলে ডাক্তারও সাহায্য করতে পারবেন। আপনি একা নন।',
      },
    }),
  },
  {
    match: /heartburn/i,
    note: n({
      id: 'heartburn', kind: 'care', tone: 'gentle', emoji: '🥛', sparkles: ['🍽️', '🤍', '✨'], icon: 'leaf',
      title: { en: 'Heartburn again?', bn: 'আবার বুক জ্বালাপোড়া?' },
      text: {
        en: 'Smaller meals eaten slowly, and staying upright for a while after eating, can soothe it.',
        bn: 'অল্প করে ধীরে খান, আর খাওয়ার পর কিছুক্ষণ সোজা হয়ে বসে থাকুন — এতে আরাম মিলতে পারে।',
      },
    }),
  },
  {
    match: /swelling|cramp/i,
    note: n({
      id: 'feet', kind: 'care', tone: 'gentle', emoji: '🦶', sparkles: ['🛋️', '💧', '💗'], icon: 'footprints',
      title: { en: 'Put your feet up', bn: 'পা দুটো একটু উঁচু করে রাখুন' },
      text: {
        en: 'Rest with your legs raised and drink some water. Sudden swelling of the face or hands needs a doctor’s check.',
        bn: 'পা উঁচু করে বিশ্রাম নিন আর পানি পান করুন। হঠাৎ মুখ বা হাত ফুলে গেলে ডাক্তারকে দেখান।',
      },
    }),
  },
];

/** Any other hard symptom day. */
export const SYMPTOM_GENERIC = n({
  id: 'symptom', kind: 'care', tone: 'gentle', emoji: '🫶', sparkles: ['🤍', '🌿', '✨'], icon: 'heart',
  title: { en: 'Tough day? We see you', bn: 'কঠিন দিন? আমরা পাশে আছি' },
  text: {
    en: 'Feeling unwell is hard. Rest as much as you can, and remember that asking for help is a strength.',
    bn: 'অসুস্থ লাগা সত্যিই কষ্টের। যতটা পারেন বিশ্রাম নিন — আর মনে রাখবেন, সাহায্য চাওয়াও এক ধরনের শক্তি।',
  },
});

/* ------------------------------------------------------------ everyday */

/** After a loss. No flowers, no cheer, nothing about trying again. */
export const LOSS_NOTES: NoteTemplate[] = [
  n({
    id: 'loss1', kind: 'everyday', tone: 'calm', emoji: '🤍', sparkles: ['🤍', '🕊️', '🤍'], icon: 'heart',
    title: { en: 'We are here', bn: 'আমরা পাশে আছি' },
    text: {
      en: 'There is nothing you have to do today, {name}. Eat something, rest, and let someone sit with you.',
      bn: 'আজ আপনাকে কিছুই করতে হবে না, {name}। একটু খান, বিশ্রাম নিন, কাউকে পাশে বসতে দিন।',
    },
  }),
  n({
    id: 'loss2', kind: 'everyday', tone: 'calm', emoji: '🕊️', sparkles: ['🤍', '🍃', '🤍'], icon: 'heart',
    title: { en: 'It was not your fault', bn: 'এটা আপনার দোষ নয়' },
    text: {
      en: 'Nothing you ate, carried or felt caused this. If the thought keeps coming back, say it aloud to someone you trust.',
      bn: 'আপনি যা খেয়েছেন, তুলেছেন বা ভেবেছেন, তার কোনোটার জন্যই এটা হয়নি। কথাটা বারবার মনে এলে বিশ্বাসের কাউকে বলুন।',
    },
  }),
  n({
    id: 'loss3', kind: 'everyday', tone: 'calm', emoji: '🌙', sparkles: ['🤍', '🌿', '🤍'], icon: 'leaf',
    title: { en: 'At your own pace', bn: 'নিজের সময় নিয়ে' },
    text: {
      en: 'Some days will be heavier than others. If most of them are, a call to 09612-119911 is a good first step.',
      bn: 'কিছু দিন অন্য দিনের চেয়ে ভারী হবে। বেশির ভাগ দিন এমন লাগলে ০৯৬১২-১১৯৯১১ নম্বরে কথা বলুন।',
    },
  }),
];

export const EVERYDAY_NOTES: NoteTemplate[] = [
  n({
    id: 'day1', kind: 'everyday', tone: 'celebrate', emoji: '💐', sparkles: ['🌸', '✨', '💗'], icon: 'heart',
    title: { en: 'Just because', bn: 'এমনিই, আপনার জন্য' },
    text: {
      en: 'You are doing more than anyone sees. Thank you for caring for yourself today, {name}.',
      bn: 'আপনি যা করছেন তা অনেকেই দেখে না। আজ নিজের যত্ন নেওয়ার জন্য ধন্যবাদ, {name}।',
    },
  }),
  n({
    id: 'day2', kind: 'everyday', tone: 'calm', emoji: '☕', sparkles: ['🍃', '🤍', '✨'], icon: 'sparkles',
    title: { en: 'A soft moment', bn: 'একটু কোমল মুহূর্ত' },
    text: {
      en: 'Take a breath, sip something warm and let yourself be proud of the small things.',
      bn: 'একটা লম্বা শ্বাস নিন, গরম কিছুতে চুমুক দিন — আর ছোট ছোট কাজের জন্য নিজেকে নিয়ে গর্ব করুন।',
    },
  }),
  n({
    id: 'day3', kind: 'everyday', tone: 'gentle', emoji: '💗', sparkles: ['🌷', '✨', '🫶'], icon: 'heart',
    title: { en: 'You matter too', bn: 'আপনিও গুরুত্বপূর্ণ' },
    text: {
      en: 'Caring for your baby starts with caring for you. Be gentle with yourself today.',
      bn: 'বাবুর যত্ন শুরু হয় আপনার নিজের যত্ন দিয়ে। আজ নিজের প্রতি কোমল থাকুন।',
    },
  }),
  n({
    id: 'day4', kind: 'everyday', tone: 'sunny', emoji: '🌈', sparkles: ['⭐', '💧', '😊'], icon: 'smile',
    title: { en: 'Little wins count', bn: 'ছোট্ট জয়গুলোও গোনা হয়' },
    text: {
      en: 'Drank some water? Rested a moment? Smiled once? That all counts. Well done.',
      bn: 'পানি পান করেছেন? একটু বিশ্রাম নিয়েছেন? একবার হেসেছেন? সবই গোনা হয়। দারুণ!',
    },
  }),
  n({
    id: 'day5', kind: 'everyday', tone: 'sunny', emoji: '🌻', sparkles: ['☀️', '💛', '✨'], icon: 'sun',
    title: { en: 'Sending you sunshine', bn: 'আপনার জন্য এক টুকরো রোদ' },
    text: {
      en: 'Whatever today brings, you do not have to do it perfectly. You are doing it with love.',
      bn: 'আজ যা-ই আসুক, নিখুঁত হওয়ার দরকার নেই। আপনি ভালোবাসা দিয়ে করছেন — এটাই যথেষ্ট।',
    },
  }),
  n({
    id: 'day6', kind: 'everyday', tone: 'celebrate', emoji: '🤗', sparkles: ['💞', '✨', '🌸'], icon: 'heart',
    title: { en: 'A hug in words', bn: 'শব্দে একটি আলিঙ্গন' },
    text: {
      en: 'You are stronger than you feel and braver than you think, {name}.',
      bn: '{name}, আপনি যতটা অনুভব করেন তার চেয়ে শক্তিশালী, আর যতটা ভাবেন তার চেয়েও সাহসী।',
    },
  }),
  n({
    id: 'day7', kind: 'everyday', tone: 'gentle', emoji: '✨', sparkles: ['💖', '⭐', '🌷'], icon: 'sparkles',
    title: { en: 'Thank you for showing up', bn: 'নিয়মিত খেয়াল রাখার জন্য ধন্যবাদ' },
    text: {
      en: 'Checking in on your health is an act of love, for you and for your baby.',
      bn: 'নিজের স্বাস্থ্যের খোঁজ রাখা ভালোবাসারই প্রকাশ — আপনার জন্য, আপনার বাবুর জন্যও।',
    },
  }),
  n({
    id: 'day8', kind: 'everyday', tone: 'calm', emoji: '🍃', sparkles: ['🌬️', '🤍', '✨'], icon: 'wind',
    title: { en: 'Breathe with us', bn: 'আমাদের সাথে শ্বাস নিন' },
    text: {
      en: 'In for four, out for six. You have got this, one breath at a time.',
      bn: 'চার গুনে শ্বাস নিন, ছয় গুনে ছাড়ুন। এক একটি শ্বাসে — আপনি পারবেন।',
    },
  }),
  n({
    id: 'day9', kind: 'everyday', tone: 'gentle', emoji: '💌', sparkles: ['💕', '🌸', '✨'], icon: 'heart',
    title: { en: 'A note for you', bn: 'আপনার জন্য একটি চিরকুট' },
    text: {
      en: 'Some days are heavy and some are light. On all of them, you are enough.',
      bn: 'কিছু দিন ভারী, কিছু দিন হালকা। সব দিনেই আপনি যথেষ্ট।',
    },
  }),
  n({
    id: 'day10', kind: 'everyday', tone: 'celebrate', emoji: '🌷', sparkles: ['💐', '💗', '⭐'], icon: 'heart',
    title: { en: 'Proud of you', bn: 'আপনাকে নিয়ে গর্বিত' },
    text: {
      en: 'Every day you choose your health, you are building a beautiful beginning.',
      bn: 'যেদিনই আপনি নিজের স্বাস্থ্যকে বেছে নেন, সেদিনই এক সুন্দর শুরুর ভিত গড়েন।',
    },
  }),
];
