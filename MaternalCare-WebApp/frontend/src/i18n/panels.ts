/**
 * The words on the phone's notification panels.
 *
 * Apart from the main catalogue because they leave this bundle: the phone
 * keeps them and draws them with the app closed (lib/panels.ts). `{n}`, `{d}`,
 * `{t}` and `{size}` are filled in there, at the moment the panel is shown.
 */
import type { Lang } from '@/i18n';
import type { ReminderKind } from '@/data/reminders';

interface KindWords { label: string; sub: string; yes: string; no: string; done: string; again: string }
interface FaceWords { name: string; title: string; text: string }
export type PanelMood = 'happy' | 'calm' | 'tired' | 'sad' | 'angry';

export interface PanelWords {
  /** what the phone itself looks up by key */
  phone: Record<string, string>;
  undo: string;
  kinds: Record<ReminderKind, KindWords>;
  water: { label: string; title: string; yes: string; no: string; tips: string[] };
  mood: { label: string; title: string; change: string; doctor: string; faces: Record<PanelMood, FaceWords> };
  readings: { label: string; title: string; sub: string; yes: string };
  week: { label: string; title: string; sub: string; plain: string };
  test: string;
}

const en: PanelWords = {
  phone: {
    'channel.care': 'Reminders and check-ins', 'channel.messages': 'Messages', 'channel.calls': 'Calls',
    hidden: 'Unlock to see it.', 'label.message': 'Message', 'label.call': 'Video call',
    'call.line': 'Your doctor is calling', 'call.answer': 'Answer', 'call.decline': 'Decline',
    reply: 'Reply', 'reply.hint': 'Write a reply', 'reply.sent': 'Reply sent',
    'reply.offline': 'Not sent, there is no connection. You wrote:', 'reply.refused': 'Not sent. Open the app to reply. You wrote:',
  },
  undo: 'Undo',
  kinds: {
    medicine: { label: 'Medicine', sub: 'Time for your medicine', yes: 'Taken', no: 'In 10 min', done: 'Taken. One less thing to remember.', again: 'We will ask again at {t}.' },
    exercise: { label: 'Exercise', sub: 'Slow is fine. Ten minutes counts too.', yes: 'Done', no: 'Later today', done: 'Well done. Drink some water now.', again: 'We will ask again at {t}.' },
    doctor: { label: 'Appointment', sub: 'Your visit is now', yes: 'See the visit', no: 'Change time', done: '', again: '' },
    test: { label: 'Test', sub: 'Bring your last report', yes: 'Done', no: 'Tomorrow', done: 'Saved. Add the report when you have it.', again: 'We will ask again tomorrow at {t}.' },
    vaccination: { label: 'Vaccine', sub: 'Your vaccine is due', yes: 'Done', no: 'Tomorrow', done: 'Marked as done.', again: 'We will ask again tomorrow at {t}.' },
  },
  water: {
    label: 'Water', title: '{n} of 8 glasses', yes: 'Add a glass', no: 'Take one back',
    tips: [
      'Water first, then everything else.', 'A good start. Keep the bottle where you can see it.', 'Two down. A slice of lemon makes the next one easier.',
      'Three glasses in. Your body is using every one.', 'Halfway there.', 'Five. A glass with each meal does most of the work.',
      'Six. You are nearly there.', 'One more to go. Have it before the evening.', 'All eight. Your body thanks you.',
    ],
  },
  mood: {
    label: 'Mood', title: 'How are you feeling now?', change: 'Change', doctor: 'Message my doctor',
    faces: {
      happy: { name: 'Happy', title: 'That is lovely to hear.', text: 'Tell someone what made you smile today.' },
      calm: { name: 'Calm', title: 'A calm day is a good day.', text: 'A glass of water, then an early night.' },
      tired: { name: 'Tired', title: 'Tired is allowed.', text: 'Drink a glass of water, then lie down for twenty minutes.' },
      sad: { name: 'Sad', title: 'Be gentle with yourself today.', text: 'Talk to someone you trust. Your doctor is one tap away.' },
      angry: { name: 'Angry', title: 'It is all right to be angry.', text: 'Step away and breathe out slowly. Then ask someone to take one thing off your hands.' },
    },
  },
  readings: { label: 'Readings', title: 'Log today’s readings', sub: 'Pressure, weight, heart rate and sleep, in about a minute.', yes: 'Log readings' },
  week: { label: 'Your week', title: 'Week {n} begins', sub: 'Baby is about the size of {size}. {d} days to go.', plain: '{d} days to go.' },
  test: 'After food, with water',
};

const bn: PanelWords = {
  phone: {
    'channel.care': 'রিমাইন্ডার ও খোঁজখবর', 'channel.messages': 'মেসেজ', 'channel.calls': 'কল',
    hidden: 'দেখতে ফোন আনলক করুন।', 'label.message': 'মেসেজ', 'label.call': 'ভিডিও কল',
    'call.line': 'আপনার ডাক্তার কল করছেন', 'call.answer': 'ধরুন', 'call.decline': 'কেটে দিন',
    reply: 'উত্তর দিন', 'reply.hint': 'উত্তর লিখুন', 'reply.sent': 'উত্তর পাঠানো হয়েছে',
    'reply.offline': 'পাঠানো যায়নি, ইন্টারনেট নেই। আপনি লিখেছিলেন:', 'reply.refused': 'পাঠানো যায়নি। উত্তর দিতে অ্যাপ খুলুন। আপনি লিখেছিলেন:',
    digits: '০১২৩৪৫৬৭৮৯',
  },
  undo: 'ফিরিয়ে নিন',
  kinds: {
    medicine: { label: 'ওষুধ', sub: 'ওষুধ খাওয়ার সময় হয়েছে', yes: 'খেয়েছি', no: '১০ মিনিট পর', done: 'খাওয়া হয়েছে। আর মনে রাখতে হবে না।', again: '{t}-এ আবার মনে করিয়ে দেব।' },
    exercise: { label: 'ব্যায়াম', sub: 'আস্তে করলেও চলবে। দশ মিনিটও কাজে লাগে।', yes: 'করেছি', no: 'আজ পরে', done: 'খুব ভালো। এখন একটু পানি খান।', again: '{t}-এ আবার মনে করিয়ে দেব।' },
    doctor: { label: 'অ্যাপয়েন্টমেন্ট', sub: 'এখন আপনার সাক্ষাতের সময়', yes: 'সাক্ষাৎ দেখুন', no: 'সময় বদলান', done: '', again: '' },
    test: { label: 'পরীক্ষা', sub: 'আগের রিপোর্ট সাথে নিন', yes: 'হয়েছে', no: 'আগামীকাল', done: 'রাখা হয়েছে। রিপোর্ট পেলে যোগ করুন।', again: 'আগামীকাল {t}-এ আবার মনে করিয়ে দেব।' },
    vaccination: { label: 'টিকা', sub: 'টিকা নেওয়ার সময় হয়েছে', yes: 'নিয়েছি', no: 'আগামীকাল', done: 'নেওয়া হয়েছে বলে রাখা হলো।', again: 'আগামীকাল {t}-এ আবার মনে করিয়ে দেব।' },
  },
  water: {
    label: 'পানি', title: '৮ গ্লাসের মধ্যে {n}', yes: 'এক গ্লাস যোগ করুন', no: 'একটি কমান',
    tips: [
      'আগে পানি, তারপর বাকি সব।', 'ভালো শুরু। বোতলটি চোখের সামনে রাখুন।', 'দুই গ্লাস হলো। এক টুকরো লেবু দিলে পরেরটা সহজ হয়।',
      'তিন গ্লাস হলো। প্রতিটিই আপনার শরীরের কাজে লাগছে।', 'অর্ধেক হয়ে গেছে।', 'পাঁচ গ্লাস। প্রতি বেলার খাবারের সাথে এক গ্লাস খেলেই অনেকটা হয়ে যায়।',
      'ছয় গ্লাস। আর অল্প বাকি।', 'আর এক গ্লাস। সন্ধ্যার আগেই খেয়ে নিন।', 'আট গ্লাসই হলো। আপনার শরীর ধন্যবাদ জানাচ্ছে।',
    ],
  },
  mood: {
    label: 'মন', title: 'এখন কেমন লাগছে?', change: 'বদলান', doctor: 'ডাক্তারকে লিখুন',
    faces: {
      happy: { name: 'খুশি', title: 'শুনে খুব ভালো লাগল।', text: 'আজ কী আপনাকে হাসাল, কাউকে বলুন।' },
      calm: { name: 'শান্ত', title: 'শান্ত দিন মানেই ভালো দিন।', text: 'এক গ্লাস পানি খেয়ে আজ একটু আগে ঘুমান।' },
      tired: { name: 'ক্লান্ত', title: 'ক্লান্ত লাগতেই পারে।', text: 'এক গ্লাস পানি খেয়ে বিশ মিনিট শুয়ে থাকুন।' },
      sad: { name: 'মন খারাপ', title: 'আজ নিজের প্রতি একটু নরম হোন।', text: 'বিশ্বাস করেন এমন কারও সাথে কথা বলুন। ডাক্তারও এক চাপ দূরে।' },
      angry: { name: 'রাগ', title: 'রাগ হওয়াটা দোষের নয়।', text: 'একটু সরে গিয়ে ধীরে শ্বাস ছাড়ুন। তারপর কাউকে একটি কাজ করে দিতে বলুন।' },
    },
  },
  readings: { label: 'রিডিং', title: 'আজকের রিডিং লিখুন', sub: 'রক্তচাপ, ওজন, হৃৎস্পন্দন ও ঘুম। এক মিনিটের মতো লাগে।', yes: 'রিডিং লিখুন' },
  week: { label: 'আপনার সপ্তাহ', title: '{n} সপ্তাহ শুরু হলো', sub: 'আর {d} দিন বাকি।', plain: 'আর {d} দিন বাকি।' },
  test: 'খাবারের পর, পানি দিয়ে',
};

export const PANEL_WORDS: Record<Lang, PanelWords> = { en, bn };
