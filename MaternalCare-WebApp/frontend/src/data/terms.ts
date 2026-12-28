/**
 * The terms of use and the privacy notice — one document, in one place.
 *
 * It used to exist twice, and both times as a promise: the registration
 * form had "I agree to the Terms and Privacy Policy" with both words linked
 * to "#", and the profile panel had "Privacy & data — who can see your
 * records" as a button that did nothing. Now both open this, the footer
 * links to it, and the version somebody agreed to is recorded on their
 * account when they register.
 *
 * Everything below describes what the application actually does — the
 * seven-day deletion window, scrypt, the guardian link, the export — not
 * what a template says an application ought to. When the behaviour changes,
 * this changes with it, and the version with it.
 */

/** Bumped whenever the wording changes in a way a person should know about. */
export const TERMS_VERSION = '2026-12-29';

export type TermsPart = 'terms' | 'privacy';

export interface TermsSection {
  id: string;
  part: TermsPart;
  title: string;
  /** one paragraph per entry */
  body: string[];
}

export const TERMS_SECTIONS: TermsSection[] = [
  /* ------------------------------------------------------- terms of use */
  {
    id: 'what-this-is',
    part: 'terms',
    title: 'What MaternalCare+ is, and is not',
    body: [
      'MaternalCare+ is a companion for pregnancy, birth and the early years: a place '
      + 'to record readings, symptoms and routines, to keep documents together, to '
      + 'reach the clinicians looking after you and to talk to other mothers.',
      'It is not an emergency service and it is not a diagnosis. The guidance it '
      + 'shows — a risk band, a suggested cause, a food to try — is built from what '
      + 'you have logged and from general clinical guidance, and it is there to help '
      + 'you decide what to raise with a clinician, not to replace one. If you feel '
      + 'unwell, contact your care team or your local emergency number. The SOS '
      + 'button tells the people you have chosen where you are; it does not call an '
      + 'ambulance for you.',
    ],
  },
  {
    id: 'your-account',
    part: 'terms',
    title: 'Your account',
    body: [
      'One account is one person. Keep your password to yourself: it is the only '
      + 'thing standing between a lost phone and your record. You can see every '
      + 'device that is signed in from your profile, and end any of them.',
      'A session ends on its own after a week without use — twelve hours for a '
      + 'clinician — and after fourteen days regardless. Changing your password ends '
      + 'every session but the one you changed it from.',
      'Sign-in attempts are limited. After ten wrong passwords on an account, or '
      + 'thirty from one address, sign-in pauses for a quarter of an hour.',
    ],
  },
  {
    id: 'clinicians',
    part: 'terms',
    title: 'Clinicians',
    body: [
      'A clinician joins by registering with a licence number and their degrees, '
      + 'and is responsible for all of it being true. An admin checks the licence with '
      + 'the medical council of its country before anyone can book, and mothers are '
      + 'shown only the degrees an admin has confirmed. Pictures sent for this check are '
      + 'optional, and only the clinician and the admins can open them; an identity card '
      + 'or a selfie is deleted once the clinician is verified. A clinician sees only the mothers '
      + 'who have booked with them or been placed in their care, and only while that '
      + 'care relationship lasts — either side can end it, with a reason, from the app.',
      'After an accepted visit or a call, a mother and her clinician can each rate the '
      + 'other. A rating is private: only an admin reads it, to act on disrespect and '
      + 'other misconduct, and the person rated is not shown it.',
    ],
  },
  {
    id: 'community',
    part: 'terms',
    title: 'The community',
    body: [
      'Posts and comments are visible to every signed-in mother, with your name on '
      + 'them. Write for people who are tired, frightened or grieving, because some '
      + 'of the people reading are. No medical advice presented as certain, no '
      + 'selling, no photographs of other people\'s children without their say-so.',
      'Anyone can report a post or a comment. A report an admin upholds hides '
      + 'the post or comment from the board, with the reason recorded; a report '
      + 'that is dismissed leaves it where it was. Nothing is deleted either way.',
    ],
  },
  {
    id: 'ending',
    part: 'terms',
    title: 'Ending your account',
    body: [
      'You can delete your account from your profile at any time; it asks for your '
      + 'password and nothing else. The account closes immediately and every device '
      + 'is signed out. Your records are kept for seven more days, only so that a '
      + 'question about your care raised in that week can still be answered, and then '
      + 'destroyed — profile, readings, logs, symptoms, documents, photographs, '
      + 'appointments, messages, posts and comments, from the database and from disk. '
      + 'Nothing about that can be reversed.',
      'Before deleting, you can download everything the application holds about you '
      + 'as a single file.',
    ],
  },
  {
    id: 'changes',
    part: 'terms',
    title: 'Changes to these terms',
    body: [
      'This document carries a version. The version you agreed to when you '
      + 'registered is recorded on your account and shown in your profile, next to '
      + 'the current one, so you can always tell whether something has changed since.',
    ],
  },

  /* -------------------------------------------------------------- privacy */
  {
    id: 'what-we-hold',
    part: 'privacy',
    title: 'What we hold about you',
    body: [
      'What you give us: your name, email, phone number, date of birth, blood '
      + 'group, your pregnancy dates and the answers from onboarding. What you log: '
      + 'blood pressure, weight, glucose, temperature, heart rate, mood, water, '
      + 'sleep, kicks, symptoms, and for a child their feeds, nappies, growth, '
      + 'milestones and vaccinations. What you upload: prescriptions, results and '
      + 'photographs. What you write: messages to your clinicians, community posts '
      + 'and comments. What you set up: reminders, appointments, and the people you '
      + 'have chosen as emergency contacts.',
      'We also keep which days you opened the app, and whether on the website or in '
      + 'the Android app, to see how many people come back. Not which pages, and not '
      + 'at what time.',
      'When you press SOS, your location is recorded with the alert and kept up to '
      + 'date until you say you are safe or close the app. It is shown to the contacts '
      + 'and clinicians the alert reaches. It is not tracked at any other time.',
      'On a consultation call we keep when it was and how long, the notes both of you '
      + 'write, the messages you send each other, what was said, as text, and the '
      + 'pictures and whiteboard sheets saved during it. You and your doctor can both '
      + 'see all of that. A picture saved as a prescription or report also goes on '
      + 'your record, where the clinicians caring for you can see it. The summary of '
      + 'the call is separate for each of you, and yours is only for you. The sound '
      + 'and video of the call are not recorded. Notes from calls before '
      + '26 December 2026 stay private to whoever '
      + 'wrote them.',
    ],
  },
  {
    id: 'who-can-see',
    part: 'privacy',
    title: 'Who can see your records',
    body: [
      'You. The clinicians you have booked with or been placed under, for as long '
      + 'as that lasts — they see your readings, logs, documents and the messages '
      + 'between you, and can build the same health report you can. A guardian you '
      + 'invite sees a summary — week, due date, latest readings, and an alert if you '
      + 'raise one — once they enter the pairing code you give them. You can remove '
      + 'their access at any time. Other '
      + 'mothers see your community posts and comments, and nothing else.',
      'The people who run MaternalCare+ see your account: name, email, phone, plan and '
      + 'payments, visits, and how much you use the app, as numbers. They do not see '
      + 'what you log, your documents, your messages or your chat with the companion. '
      + 'They do read community posts that were reported, feedback you send, and '
      + 'ratings you give privately.',
      'Nobody else. There is no advertising, no analytics tracker and no data '
      + 'broker. The application does not sell, share or license your records.',
    ],
  },
  {
    id: 'how-it-is-protected',
    part: 'privacy',
    title: 'How it is protected',
    body: [
      'In a deployment every connection is encrypted; a request over plain http is '
      + 'refused. Passwords are never stored — only a slow hash (scrypt) that the '
      + 'application checks against, and that nothing prints or logs. The token that '
      + 'keeps you signed in is stored hashed as well, so a copy of the database is '
      + 'not a set of logins. Pages of your record are marked so that browsers and '
      + 'proxies do not cache them.',
      'Health records cannot be made risk-free. What we can promise is that the '
      + 'protections above are real, are checked, and are described here honestly.',
    ],
  },
  {
    id: 'optional-services',
    part: 'privacy',
    title: 'Optional services',
    body: [
      'The symptom logger can take dictation. When you use the microphone, the '
      + 'recording is sent to a speech-to-text provider configured by whoever runs '
      + 'this deployment, turned into text, and discarded; nothing is stored on '
      + 'either side. If no provider is configured, your browser\'s own recognition '
      + 'is used, which in most browsers is a service run by the browser\'s maker. You '
      + 'will always be asked before the microphone is used.',
      'Call summaries come with a paid plan, a number of them each month. On the Free '
      + 'plan nothing said on a call is turned into text and no summary is written, '
      + 'also when you paid for the visit. On a call that is summarised, what you and '
      + 'your clinician say is turned into text in the same way, so '
      + 'that the call summary can include it. The call screen then shows whether '
      + 'this is on, and you can switch it off for your own voice at any moment. If '
      + 'an AI service is set up, it writes the summary from the text, the notes and '
      + 'the messages; your names, phone numbers and email addresses are taken out '
      + 'before they are sent. Without one, or if you are under 18, the application '
      + 'sorts the lines itself.',
      'The health checks, warnings and risk assessment are fixed rules inside this '
      + 'application. No third party receives your readings to produce them.',
      'AI suggestions are separate, and come only with a paid plan. On the Free plan '
      + 'nothing is sent. When you ask for a paid plan you agree to AI reading your log, '
      + 'and it is on when the plan starts; you can turn it off at any time in your '
      + 'profile. You must be 18 or over. They are '
      + 'written by Claude, made by Anthropic, a company in the United States. For '
      + 'everyday suggestions it receives your stage or pregnancy week, an age band, '
      + 'foods you are allergic to, and up to 14 days of water, sleep and mood, and '
      + 'your child\'s feeds and sleep. If something you logged is unusual or keeps '
      + 'going, it also receives up to 30 days of symptoms and readings with your '
      + 'conditions, to prepare a review. That review goes to your doctor, never '
      + 'straight to you; you see only the message your doctor sends. Explanations of '
      + 'your vaccine and exercise plans use the plan and the answers behind it.',
      'The companion, where your plan has it, is a chat with a different AI: GPT, made '
      + 'by OpenAI, a company in the United States. It has its own switch, which is off '
      + 'until you agree. It is not a person, a doctor or a counsellor. It receives what '
      + 'you write there and the chat of the last 7 days, your stage or pregnancy week, '
      + 'an age band, and up to 14 days of mood, sleep, water and symptoms, with your '
      + 'child\'s age in months, mood, feeds, sleep and symptoms. Your measurements and '
      + 'conditions are not sent. The names, numbers and birth dates we hold are taken '
      + 'out first. OpenAI says it keeps this for up to 30 days to check for misuse, and '
      + 'does not use it to train its models by default. A message our rules recognise as '
      + 'about self-harm, violence or something urgent is not sent and not kept: you '
      + 'are shown who to call instead, and nobody is told. The rules cannot recognise '
      + 'every wording. The chat is kept for 30 days, only you can read it here, and '
      + 'you can delete it at any time.',
      'Reading a prescription has its own switch too, off until you agree. Then each '
      + 'prescription photo or PDF you add is sent to Claude, made by Anthropic, whole: '
      + 'with your name, your doctor\'s and anything else printed on it. What it reads '
      + 'comes back to you as a list. We keep nothing of that list until you add it to '
      + 'your record. What you confirm sets your reminders, goes to your health '
      + 'conditions and readings, and is given to Claude as text, without names, so that '
      + 'its suggestions and your doctor\'s reviews take it into account. AI can misread '
      + 'a prescription, and it does not advise you on medicines: follow the paper and '
      + 'your doctor.',
      'Reading a test report is part of Care Plus and has a switch of its own, off until '
      + 'you agree. Then each report you add is sent to Claude in the same way, whole, '
      + 'with your name and anything else printed on it. What it reads waits for you '
      + 'to check it, for up to 30 days, and is then deleted. What you confirm is kept '
      + 'with the report; blood pressure, fasting sugar, weight, temperature, pulse and '
      + 'your baby\'s heart rate go to your readings if you leave them ticked. Your '
      + 'results are given to Claude as text, without names, for your doctor\'s '
      + 'reviews. For your everyday suggestions it is told only which kinds of food '
      + 'suit you. Results about HIV, syphilis, hepatitis and other infections of that '
      + 'kind are not given to it again. AI can misread a report and does not tell you '
      + 'what a result means: ask your doctor.',
      'Apart from what is printed on a prescription photo or a report, your name, contact details, date of birth and your child\'s name are not sent, '
      + 'and entries in your log about self-harm, violence or other very private matters are left '
      + 'out. You can see exactly what would be sent from your profile. Anthropic '
      + 'says it deletes this within 30 days, keeps it longer only where the law or '
      + 'its safety rules require, and does not use it to train its models by default.',
      'If a symptom-triage service (Infermedica) is set up, and AI is on for your paid plan, '
      + 'it receives your age and the names of the symptoms you logged.',
    ],
  },
  {
    id: 'how-long',
    part: 'privacy',
    title: 'How long we keep it',
    body: [
      'For as long as your account exists. After you delete it: seven days, then '
      + 'nothing of your record. What is kept is the reason you gave for leaving, separated '
      + 'from your name, email and phone, as anonymous feedback. If you paid for a plan, '
      + 'the plan, date and amount stay in our accounts, without your name.',
    ],
  },
  {
    id: 'your-rights',
    part: 'privacy',
    title: 'Your rights',
    body: [
      'You can see everything the application holds about you by downloading it '
      + 'as a single file from your profile. You can correct your details from the '
      + 'same place. You can delete the account, and everything with it, whenever you '
      + 'choose. Questions about any of this: hello@maternalcare.app.',
    ],
  },
];

export const sectionsFor = (part: TermsPart) => TERMS_SECTIONS.filter((s) => s.part === part);
