# Patch notes

## 2026-12-29 — The two apps stand in the middle of the footer

- MaternalCare+ and Guardian were in a narrow column on the left, under the email address. They now have a row of their own in the middle, side by side, under the links. On a phone one is under the other.

## 2026-12-29 — The check-in asks only what fits her, and only when it is due

- **"Baby's heartbeat" is no longer asked.** Only a clinic can measure it. It still comes into her record from a test report, and the chart stays.
- A child's feeds are asked until the first birthday and wet nappies until the second; the mother of an older child sees neither, in the check-in or on the Vitals page.
- **Each reading has its own rhythm** (`clinical/cadence.mjs`), and the form says it beside the name:

  | Reading | How often |
  |---|---|
  | Water, sleep, mood | every day |
  | Baby's movements | every day from week 28; optional from week 16 |
  | Baby's feeds, wet nappies | every day until six months |
  | Blood pressure | every day if it is high or was before; every 3 days from week 20 and for six weeks after the birth; weekly earlier in pregnancy; otherwise every two weeks |
  | Weight | weekly in pregnancy, otherwise every two weeks |
  | Blood sugar | every day with diabetes; every two weeks if she has logged it before; otherwise not asked |
  | Temperature, pulse | only offered |

- **"Good to update" reminders.** The bell says "It has been a week since you updated your weight. It is good to update this once a week", and puts the daily ones in one line. Pressing one opens the form and puts it away until the next time round; logging the reading clears it. After a loss there are none.
- On the website the same comes as one push message a day, between 7 and 9 in the evening, only for what is still open. After a week without logging the daily ones stop, and after two months all of them. In the Android app the "readings" panel follows the same dates instead of every Saturday, and the widget shows what is due.
- The number box in the check-in is level with the minus and plus buttons; the unit sits under it.
- New table: `0057_reading_reminders`. Until that migration is run no push is sent; the rest works without it. The app and widget parts come with the next build of the Android app.

## 2026-12-29 — Edit info in the profile, and a line for each stage

- "Edit profile" did nothing when tapped. It is now "Edit info": her name, phone number and email, none of which could be changed before. Photo, bio, blood group and age are still changed in the panel itself.
- A new email needs her password, since she signs in with it. It must not belong to another account, a reset link sent to the old address stops working, and the old address is told about the change by email. A phone number may be typed in Bangla digits.
- Under "Something has changed?" the line now depends on her stage: planning, pregnant, new mother, and mother of a child over one. A new mother whose child has turned one reads the child's age, and that it is time for the next stage. The sentence about advice and warning signs is gone from there.
- The "Your plan" card has the red light of the Care Plus card on the Plans page behind it, on every plan, and its small print is darker.
- New: `GET` and `PATCH /api/account/contact`, for mothers only. `npm run api:audit` checks them: 243 passed.

## 2026-12-29 — The API check passes again

- `npm run api:audit` had 9 failing checks. The API was right in all of them; the check still described older rules. It now follows today's: a reading may be at most two years old, a doctor who registers is offered to mothers only after an admin has verified the licence, and a doctor sees only their own care endings and SOS alerts.
- Three of the nine came from the check itself: it ended the care between Ayesha and Dr. Lena, which also cancelled their seeded visit. It now uses a mother made for the check, and removes her afterwards.
- It also left an SOS and its messages to the doctors behind after every run, which made `npm run db:test` fail afterwards. Both are now removed.
- Checked twice in a row on a test database: 234 passed, and the seeded visits are as they were.

## 2026-12-29 — The password hash no longer leaves the server

- `GET /api/me` and `PATCH /api/me` sent the whole account row to the signed-in user, with the password hash and the suspension notes in it. They now send the name and the stage, which is all the site and the apps read. Only the account's own user could see it.
- The other answers were looked through too, and none sends the hash. `npm run api:audit` now checks every answer it gets and fails if a hash is in one.

## 2026-12-29 — One account, from planning to pregnant to new mother to full mother

- **She can move to the next stage herself.** The card at the top has a button for it: "I am pregnant" while planning, "My baby is here" from week 37, and "Something has changed?" at every other time. The profile has it too. Before, only the pregnancy card had a small link for it.
- **The app also asks by itself**, as a pop-up when she opens the site or the app:

  | Stage | When she is asked |
  |---|---|
  | Planning | after 30 days, then every 30 (60 once she has been trying for six months) |
  | Pregnant | every week from week 37, every day from the due date; before that only if she has been away for three weeks |
  | New mother | on the first birthday, for three days, then every week |
  | Full mother | every 90 days |
  | After a loss | never |

  The question about another pregnancy can be switched off. Around the due date and the birthday a notification is sent too, and it does not say what it is about. The pop-up never covers a red warning.
- **At 41 weeks or more, "not yet" is answered with advice** to talk to her doctor that day.
- **After each change:** a short message made for that stage, then her earlier records being looked at, then a full screen in the colour of the new stage. A second baby, and a pregnancy after a loss, have words of their own. After a loss there is no question and no welcome, only the message and the quiet page.
- In English the main sentence of each pop-up is in the same italics as her name in the greeting; Bangla has no italics and stays as it is. On the welcome screen the words rise out of a blur one after another. On a phone the pop-ups stand in the middle with space above and below; a long one scrolls inside.
- **Nothing she logged is lost.** A pregnancy that is over is closed and kept. The old one used to be written over by the next.
- **A change made by mistake can be taken back within 24 hours**, until something is logged for the new baby.
- Corrected on the way: answers from an old pregnancy no longer count in a new one (twins, first pregnancy, past problems); the stage and its dates are saved together or not at all; a new mother's page becomes a full mother's at one year; the timeline stops counting weeks after the birth; a child is "1 year" on the birthday and not "11 months"; the date picker opens upward when there is no room below.
- `npm run stages:test` checks the moves on a test database. `npm run dashboard:test` fails if a message or a refusal has no Bangla.
- **Needs migration `0056_stage_changes`.** Until it is run the app works as before and does not ask.
- **Not done:** twins are entered as one baby. The APKs were not rebuilt. No clinician has read the new messages.

## 2026-12-29 — Numbers you can type, and one weight chart that makes sense

- The number between − and + on the dashboard tiles (kicks, feeds, sleep, water) can be tapped and typed, in English or Bangla digits. A number that cannot be right is not saved, and the tile says which numbers can.
- Today's mood, before she has chosen one, asks "How are you feeling?" and is no longer cut on a narrow phone.
- Vitals has one weight gain card instead of two that disagreed. The old chart drew the range for the whole pregnancy flat over every date, so a mother the card called "a little over" lay under the minimum. The usual range now rises week by week, with her own weight drawn on it.

## 2026-12-29 — The mother's side in Bangla, and a header that stays put

- **The Vitals page is in Bangla from top to bottom**: readings outside the range, weight, every chart, sleep, mood, water, the health report button, the baby's day and the whole care plan. The greeting above the tabs is too. Before, these were typed in English in the code, so switching language could not change them.
- **The care plan is written in the language on her screen.** The Bangla is in `models/i18n/guidance.js` and `conditions.js`, kept under the English sentence it belongs to. Units (mmHg, mg/dL, °C) stay as they are on the meter. The clinician's page stays in English.
- **The header no longer moves when the language changes.** Each button is as wide as its longer language, so "Get the app" keeps its words in both. The links stand midway between the name and the EN / বাংলা switch, which lost its small icon in the bar to make room.
- The tab bar at the bottom is a little wider: "Reminders" and "শারীরিক তথ্য" were cut short.
- The baby's sleep chart was always empty, in both languages. It now draws its line.
- `npm run plan:test` now builds plans in both languages and fails if a sentence is left in English or the two do not say the same things.
- **Dashboard, Reminders, Doctor and Community are in Bangla too**, with what opens from them: SOS, the bell, symptoms, the daily check-in, adding a reminder, vaccine and exercise suggestions, her profile, feedback and deleting the account.
- **Vaccine and exercise plans** are worked out in English as before and put into Bangla at the end (`models/i18n/vaccines.js`, `exercise.js`). The AI and the clinician still get the English.
- **What may cause a symptom and what helps** has Bangla for all 943 lines (`clinical/causes.bn.mjs`). It is a file of its own, loaded only in Bangla.
- What is stored stays in English: a vaccine, a mood or a relation is turned into her word only on the screen. What people wrote themselves, and the lines meant for her doctor, are left as they are.
- `npm run plans:bangla` (part of `test:rules`) fails if a plan, a cause or a relief line is left in English. `npm run dashboard:test` now also fails if a Bangla line has a blank that nothing fills.
- **Creating an account, signing in and the questions after it are in Bangla**, with an **EN / বাংলা** switch on each of those pages. Switching halfway keeps what she has filled in. The answers are saved in English as before (`i18n/signup.ts`), and `npm run dashboard:test` fails if a question, an answer or an error has no Bangla.
- **A forgotten password** is reset in the language she was already using: Bangla if she had picked Bangla, English if not. The link in the email carries it, so it holds on another phone too.
- **A new account keeps the language she signed up in.** It used to go back to English at the first question. A language picked before signing in is now saved to the account too.
- A refused password (too short, too easy) showed no reason on the mother's sign-up form. It does now.
- **Still in English:** the clinician's sign-up form, the password reset email, the terms and privacy text, the public pages, and AM/PM.
- **None of the new Bangla health sentences have been read by a clinician.** No migration, and the APKs were not rebuilt.

## 2026-12-29 — Pressing twice does it once

- **Paying for a visit twice at the same moment made two visits and two payments.** It is now one: the second press shows the visit the first one booked. Two mothers paying for the same time also take turns, so one has it and the other is offered other times and pays nothing. The same holds for a free request and for moving a visit.
- **SOS pressed twice at once raised two alerts.** It is now one.
- **Every other button that saves something**: the same person sending the same thing again while the first is on its way, or within 1.5 seconds after it, gets the first one's answer and nothing is saved twice (`middleware/once.js`). The app and the site also send a double press only once (`lib/api.ts`). Two exceptions on purpose: a glass of water, where twice means two, and the same chat message sent again after the first arrived.
- **One email, one account** was already a rule in the database, for mothers and clinicians together and however the capitals are typed. Signing up with a used email now opens a dialog with three ways on: **Sign in**, **Forgot password** (both with the address filled in) and **Use another email**. It used to be one red line, out of sight on the clinician's long form.
- Tested by `npm run twice:test` on a real PostgreSQL with requests sent together. No migration. No payment company is connected yet; when one is, its own transaction number has to be made unique too.

## 2026-12-29 — A call nobody answered is not a button

- In the list of past calls, a cancelled, missed or declined call no longer opens an empty summary page. It is a plain line with its date and what happened. Calls they talked on open as before.
- One exception: if the clinician wrote notes while it was ringing, it still opens, so the notes are not lost.

## 2026-12-29 — Call summaries belong to a plan: 2 a month on Care, 8 on Care Plus

- **On Free no call is analyzed, also when she paid for the consultation.** No summary is written, for her or for the doctor, and nothing said on the call is turned into text or sent anywhere. Notes, messages and pictures work as before, and the doctor can still write a summary by hand.
- In its place she reads "With a paid plan, the system analyzes your call and creates a beautiful, organized summary", with **See plans**.
- **The words for what is read are red**: "your prescriptions", "your reports" and "analyzes your call", in both languages.
- **Care has 2 a month and Care Plus 8** (`callsPerMonth` in `config/plans.js`). The Plans page and her plan card show it. One call counts once, though the doctor gets a summary too and either can have it written again.
- A call from before her plan began is not analyzed by itself, which would use up what she just paid for. She can press the button for it, and the screen says that it uses one. A call past the month's limit stays without one.
- The terms say this now, so their version is `2026-12-29`.
- **Migration `0055`** adds `video_calls.analysed_at`.
- Tested by `npm run calls:test` on a real PostgreSQL and looked at in a browser as a mother on Free, on Care, and as the doctor. **Not tested: a real call.** The APKs were not rebuilt.

## 2026-12-29 — Weekly reading that fits each mother

- **47 articles instead of 13**, with reading of its own for every stage: passing the due date, signs of labour, blood pressure, blood sugar, iron, sleep, mood, food, vaccines and warning signs, and more for planning, new mothers and parents. At 42 weeks a mother used to find nothing about being past her date.
- **Her own record comes first, then her week.** Two mothers in the same week, one with high pressure and one with high sugar, see different articles at the top, and the card says why: "For you: blood pressure". It uses the same rules as the health news. The list is worked out again each time she opens Community.
- **Four are shown at first**, so the box does not overwhelm, and "Load more" adds two at a time. The warning signs are always among the first four.
- **After a loss nothing is about babies or a pregnancy**, whatever her record shows.
- **Every article is in Bangla too**, with its headings and the words in its drawings. The wavy line that meant nothing is gone, and so are the percentages in the iron drawing, which had no source.
- Each article links to a public page of WHO, NHS, CDC or The Lullaby Trust. The line "reviewed by clinicians" was not true and is gone.
- The articles' words load only when she opens Community, about 15 KB. The phone's widget shows the same first article, in her language.
- No migration.
- Tested by `npm run reading:test` and looked at in a browser, in both languages, for all five stages. The widget was not looked at on a phone, and the APKs were not rebuilt.

## 2026-12-29 — Asking with a photo, and more categories

- **A picture button sits beside "Ask a question"** in the community. It opens her photos at once, with the question box ready behind them. Before, a photo could only be added after opening the box, and was easy to miss.
- **A question starts under "No category"**, and she can choose one of twelve. New: Planning, Pregnancy, First trimester, Third trimester, New mother, Baby care and Feelings.
- Categories open in a panel with a colour and a sign for each, and as a sheet from the bottom on a phone. The back button closes it.
- **One "Filter" button beside "All"** replaces the row of categories above the board. She can tick one or several, sees how many posts each has, and the board follows as she ticks.
- Health news no longer sends NewsData.io a setting that only paid plans accept, and asks each service at most every three hours. It still needs a key: see `NEWS_FEED_SETUP.md`.
- A post without a category was shown under "Symptoms". It now shows none. Asking the server for one category works too; it used to fail.

## 2026-12-29 — Health news that follows each mother

- **News is fetched once a day and shared out.** Mothers are in 25 groups, five for each stage, chosen from their own readings, logs, symptoms, conditions and answers. Everyone in a group sees the same stories that day, five each; a mother in two groups gets three and two.
- **A story is its picture, headline and source, nothing more.** She reads the rest on the publisher's page. Three show at first, and "Load more" brings all five.
- **The day before's stories are deleted by themselves** as the new ones come in, every morning from 6:00 Dhaka time. The table never holds two days of a group. If a service gives nothing new, the last ones stay for at most three days.
- 50 to 100 requests a day however many mothers there are; the free plan allows 200.
- The news services are asked for a subject and a language only.
- **The questions were written wrongly.** Phrases had no quotes, so "maternal health" was looked for as two separate words and little matched. With few stories from Bangladesh, the whole world is now asked.
- No headline about a death, a killing or an accident. After a loss, no story about a pregnancy, a birth or a baby.
- **Each story shows its own picture.** Our server fetches it, makes it small and keeps it until the story goes. The publisher does not learn who sees it. Without a picture, and always after a loss, the drawing shows.
- New package: `sharp`, which makes the pictures small.
- **Migration `0054`** adds `news_stories` and `news_pictures`.
- Tested by `npm run news:test` with a stand-in for the network. **Not tested: a real news service, which needs a key.** Without `NEWSDATA_API_KEY` or `GNEWS_API_KEY` on the server the news box stays empty: see `NEWS_FEED_SETUP.md`.

## 2026-12-29 — Every call within reach, summaries that write themselves, better Bangla

- **A mother can reach every call she has had.** Her list stopped at the last 6; the doctor's stopped at 30. Both now have "Show older calls".
- **The list shows the summary.** Up to three points under each call, one from each heading, without opening it. Each person sees only their own summary.
- **A summary no longer depends on keeping the screen open.** The server writes both sides' summaries 40 seconds after a call ends. If it was asleep or restarted, the next look at the list writes the missing ones from the last 14 days, and opening an older call writes that one. One that somebody emptied by hand stays empty.
- **Bangla speech goes to Sarvam AI first**, when `SARVAM_API_KEY` is set. In an open test of 1,001 Bangla clips (Riverborn, Dhaka, September 2026) Sarvam's earlier model got 7% of the letters wrong and OpenAI's `gpt-4o-transcribe` 29%. English medical words stay in English. OpenAI still hears what Sarvam cannot answer. The symptom logger uses the same service.
- **Google's free Gemini can be tried on test calls**, with `GEMINI_API_KEY`. The demo accounts may use it with each other at once; other test accounts go in `GEMINI_TESTERS` by email. It turns their speech into text and, with no other AI set up, writes their summaries. Every other call ignores it: Google's terms forbid clinical use, and on the free plan let its people read what is sent. The call screen tells the two testers so.
- **Silence is left out before the sound is sent.** The recorder pauses after a second of quiet and runs again just before the next word. In a browser test 20.5 seconds with two long silences became 11.8, with no word cut. It adds no library to the page.
- The AI that writes the summary is told how Bangla speech goes wrong: it may work out an ordinary word from the lines around it, never a medicine, dose, number or date.
- No migration.
- Tested on a local database by `npm run db:test` and `npm run voice:test`, and clicked through as mother; the doctor's list was checked through the API. **Not tested: real Bangla speech through Sarvam or Gemini, which needs a key, and a real call.** The APKs were not rebuilt.
- **Before this goes live:** put `SARVAM_API_KEY` in Render, and turn data retention off in Sarvam's dashboard. Its privacy policy names 30 days as the default, and our terms promise that no sound is kept.

## 2026-12-28 — Notification panels in the Android app

- **Each kind of reminder has its own panel** with a picture and buttons: Taken or Done, and a later time. What she pressed is kept, can be undone, and shows under the reminder as "Taken 9:02 PM".
- **Four check-ins come with them**: water twice a day, mood in the evening, readings once a week, and a new week while she is expecting. Each has a switch on the Reminders tab. One she has already answered that day is skipped.
- A mood gets a kind word and a suggestion back. "Log readings" opens the form for today's readings.
- The buttons work with the app closed. Without a connection a press waits on the phone and is sent later.
- On a locked phone set to hide private content, a panel says only that there is something to see.
- **A doctor's call and messages can reach the closed app**, through Firebase. She can answer or decline, and both sides can reply from the notification. A mother is now also told when her doctor writes.
- Signing out removes the panels, the alarms and the phone's address.
- Panels follow the app's language and the phone's light or dark theme.
- Tested on an emulator with Android 17 and by `npm run panels:test`. **Not tested yet: a real Firebase project, and a real phone.**
- **Before this goes live:** apply migration `0052`, put `google-services.json` in `MaternalCare-App/android/app/`, set `FIREBASE_SERVICE_ACCOUNT` on the server, and build a new APK. Without Firebase, everything except calls and messages works.

## 2026-12-28 — AI reads test reports, on Care Plus

- **On Care Plus, the reports a mother adds together are read by AI**, up to 10 readings a month. Care reads prescriptions only, and the box above reports says so.
- **She does not wait for it.** A report has many pages, so it is filed first and read afterwards. She can leave the page; a notification that names no result tells her when it is done, and the bell keeps it.
- **Nothing is used until she has checked the list.** She can correct a value or cross a line out. Blood pressure, fasting sugar, weight, temperature, pulse and the baby's heart rate go to her readings if she leaves them ticked.
- AI only copies. "Below" and "above" are measured against the range printed on the paper, and nobody but her doctor says what a result means. The sex of an unborn baby is never shown.
- What she confirms is given to AI for her doctor's reviews. For her everyday suggestions AI is told only which kinds of food suit her. HIV, syphilis and hepatitis results go to neither.
- It has a yes of its own, and a switch in "Your plan".
- **Before this goes live:** apply migration `0053`. Without it, reports are only filed, as before.

## 2026-12-28 — Clearer box for adding papers

- On the Free plan, the line about reading prescriptions has a border, a light tint and a button to the plans. Before, it was easy to miss.
- The size of a file, and how much smaller it was made, is no longer shown. It means nothing to a mother.
- The ✕ that takes a chosen file out is small and red, and grows a little under the pointer or a finger.

## 2026-12-28 — Pictures are no longer lost at a deploy

- **Every uploaded picture is now kept in the database**: prescriptions and reports, profile photos, photos in a chat and pictures on community posts. Before, only pictures from a call were; the rest sat on Render's disk, which is wiped at each deploy and restart.
- The file on disk is only a copy to read from. When it is missing, it is written back the first time somebody opens the picture.
- Deleting a document, replacing a profile photo or deleting an account deletes the bytes too. Deleting an account now also removes that person's chat photos from the disk, which it did not.
- Pictures lost before this cannot be brought back. They have to be added again.
- **Before this goes live:** apply migration `0050`. Without it, sending a photo in a chat, posting to the community and changing a profile photo fail.

## 2026-12-28 — AI reads a prescription, and she decides what is used

- **Under each prescription she adds**, AI lists what it read: medicines, exercise, vaccines, tests, the next visit, diagnoses, symptoms and measurements. She can change a name, cross a line out, and change or turn off a reminder.
- **Nothing is used until she presses "Add to record".** Then the picture is filed and the reminders are set. A diagnosis goes to her health conditions, and blood pressure, weight, temperature and pulse go to her readings.
- A line that was hard to read, has no number of days, is finished, or is only "if needed" starts with no reminder.
- **Afterwards** a popup shows what was taken from all of them. The bell keeps it until she opens it, and her phone gets a notification that names no medicine.
- The list can be opened again beside the prescription. Deleting the prescription takes back the condition it added; her reminders stay.
- **AI keeps the prescriptions in mind but never advises on medicines.** A suggestion that says to take or leave one, asks whether she missed it, or names one of hers is dropped.
- It asks first, because the whole photo is sent with the names printed on it. She can turn it off in her profile.
- Care reads 10 prescriptions a month and Care Plus 30. On Free, after a loss, or under 18, prescriptions are added as before.
- The companion is not told about prescriptions.
- A course of medicine now counts as one in the number on the Reminders tab, not one for each day.
- Tested by `npm run prescriptions:test`, with a pretend Claude. **Not tested yet: a real key and real handwriting.**
- **Before this goes live:** apply migration `0048`, after `0047`, and set `ANTHROPIC_API_KEY`. Without the migration or the key, prescriptions are added as before.

## 2026-12-28 — Angry is a mood, and a link opens the readings form

- **Angry** joins the moods on the dashboard and in the daily check-in. Exercise and advice treat it like stress or sadness.
- **`/mother?log=today`** opens the form for today's readings at once. The coming notification panels use it.
- **Before this goes live:** apply migration `0051`; without it, saving Angry fails.

## 2026-12-28 — A doctor is told when a patient writes

- **A notification at once** when a patient writes, and one for several lines in a row. Doctors turn it on in the Inbox or on the overview; until now they had no way to.
- **A reminder while nobody answers:** after 3 hours, then once a day, between 8 in the morning and 10 at night. It stops when the doctor replies, or 2 days after the patient's last message. One reminder covers everybody waiting.
- An email goes instead when no device could be reached. The phone app cannot receive these notifications yet, so there the email is the only one.
- No notification or email names the patient or shows the message.
- **Add photo** now offers camera and gallery on a phone. Before, the Android app opened only the files.
- The texts around the charges and the licence check are shorter.
- Rules in `models/replyReminderModel.js`; tested by `npm run replies:test`.
- **Before this goes live:** apply migration `0049`. The site needs `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, or every deploy switches the notifications off, and `RESEND_API_KEY` for the email.

## 2026-12-28 — Doctors set what they charge

- **Registration asks two charges:** a video consultation and how long it is (10 to 40 minutes), and messaging and how many days it lasts (7, 15 or 30). A doctor changes them from **Profile → Charges** at any time, and no admin has to agree.
- **One line under each charge says what others charge**, for example "Most doctors like you charge ৳600–৳750."
  - *Like you* is the same specialty and country, within 5 years of experience, and the same length. With fewer than 5 such doctors it widens, but never beyond the specialty.
  - *Most* is the middle 60% of the prices doctors set themselves.
  - While fewer than 5 doctors in the specialty have set a price, it says a fair starting price for their experience instead. Rules in `models/feeGuideModel.js`.
- Mothers see both prices and how long each lasts before they book. A visit already paid for keeps its price and length.
- A doctor who has not set a charge keeps the price worked out from their degrees and years, as before.
- The length is shown, not enforced: a call is not cut off when the time is up.
- **"Your records are being verified"** stands at the top of the portal and the profile until an admin has checked the doctor. They can open every page meanwhile, but no mother sees or can book them.
- **Before this goes live:** apply migration `0047`, after `0046`, then deploy. The installed Android app still says "1 month chat" until it is rebuilt.

## 2026-12-28 — Checking that a doctor is a doctor, and each of their degrees

- **Doctors from any country can register.** The form asks which country they are registered in, and the number is called what it is called there. 15 countries have a link to their register; for any other, the doctor names the council and the admin asks for a certificate of good standing.
- **US numbers are looked up automatically** in the public NPI registry, and the admin sees whether the name matches. Only the number is sent. An answer never verifies anyone by itself, because anybody can copy a number.
- **BMDC is checked by hand.** Its site has a captcha and we found no public service for programs. The admin copies the number and opens the register with one press. If BMDC gives access, it goes into `models/licenceModel.js`.
- **Each degree is its own entry**, with a photo beside it marked "Optional · best if you upload it", and one optional photo of a business card that lists them all. Only the basic medical degree is required.
- **Mothers see confirmed degrees only**, and only those count towards the ranking. The basic degree is confirmed with the licence; an admin confirms the others one by one and writes where it was seen.
- **Fixed:** a verified doctor could change their own name, specialty, years and degrees with nobody checking. Now an admin accepts the change first, and mothers see the old details until then.
- **Fixed:** "FCPS Part-1" was priced as a full FCPS. The admin is now warned about unfinished degrees.
- **Fixed:** the same licence could be registered twice, written as `A-12345` and `12345`.
- To verify, an admin ticks what was checked and says how they know it is the same person: photo, video call or workplace. Who checked what, and when, is kept.
- A rejected doctor can correct the number and send it again. A licence with an end date comes back to the list 30 days before it.
- Only the doctor and the admins can open the pictures. An ID card or a selfie is deleted once the doctor is verified.
- Doctors who are already verified keep their degrees as confirmed. Look at them once in Admin → Licences → Verified.
- Tested by `npm run doctors:test`.
- **Before this goes live:** apply migration `0046`, then deploy. The new code does not run without it.

## 2026-12-28 — Several prescriptions at once, and much smaller pictures

- **Prescriptions and reports** can be chosen, dropped or photographed several at a time, up to 20 in one go, by the mother and by the doctor. Each has its own title, date and crop before anything is sent, and one date can be used for all.
- If one file fails, the others are still added and that one stays in the box to try again.
- **Pictures of papers are about a third of their old size.** Each picture is now measured: it gets the lowest JPEG quality that still keeps its writing. Before, every picture got the same high quality. Whiteboard pictures from calls go through this too.
- The doctor's box now suggests a date from the file, as the mother's already did.

**Scanned PDFs are made smaller too** (`frontend/src/lib/pdfShrink.ts`, `pdf-lib`, loaded only when a PDF is chosen).
The page pictures inside are shrunk like photos; text is not touched. Signed, locked or unreadable PDFs are uploaded as they are. A PDF up to 40 MB can be chosen; it must be under 5 MB once shrunk.
One made-up two-page scan went from 4.7 MB to 297 KB.

## 2026-12-28 — Call buttons that are hers, and a shorter care plan

- **Be seen today**, **Go to hospital now** and the risk card now show two call buttons from her own SOS screen: the emergency number she set (999 unless she changed it), and one guardian. The guardian is her husband, else her father, else her brother, else the first other person she saved with a number.
- The buttons are short and sit side by side: "Call 911" and "Call Imran (Husband)".
- In the Android app, one tap on the guardian's button starts the call. The app asks once for permission to make calls; without it the dialler opens. Android keeps emergency numbers such as 911 and 999 for its own dialler, so that button opens the dialler with the number in it, as both buttons do on the website. Needs a new app build.
- The card says each thing once. The general sentence under the heading is gone when a sign below it says what to do, and a sign no longer repeats "see a doctor today".
- A sentence that says "call 999" shows her own number when she set another one.
- When she logs violence at home, or that someone hurt her child, no button calls a guardian, because that person may be the one hurting them.
- **16263 is gone** from the whole app: it is not in SOS and only works in Bangladesh. The text now says to go to the nearest hospital if nobody can be reached.
- **Your care plan** no longer lists what it was built from.

## 2026-12-28 — Visit dates from real bookings, and a tidier database

- **Last seen** and **Next visit** on a doctor's page and in the health report now come from the bookings. They used to show dates from the demo data. A doctor sees the visits with them only; the mother's report covers every doctor.
- Migration `0045` removes what nothing reads: the `hospitals` table, old counters on posts and doctors, the stored visit dates, an empty reviewer column and two duplicate indexes. The new code runs with or without it, so deploy first and migrate after.

## 2026-12-28 — Only an admin can add an admin

- **Admin → Admins.** An admin types an email and their own password, and that person gets a link that works once, for 48 hours. They choose their own password and then sign in on the normal sign-in page, which opens the admin page by itself. There is no separate admin sign-in. When email is not set up, the link is shown once for the admin to hand over.
- **Nobody can make themselves an admin.** Sign-up only ever makes mothers and doctors. The database now holds the rule too: a role can never change, and a new admin is refused without an invitation.
- An invitation never turns an existing account into an admin. Email addresses are not verified at sign-up, so such an account could belong to somebody else.
- An admin can remove and restore another admin, with their own password. Nobody can remove themselves, so one is always left. A removed admin is signed out at once and their open invitations stop working.
- Every admin gets an email when the list of admins changes, and System shows who did what.
- Admins are signed out after 2 hours unused (it was 7 days), and need a password of 12 characters or more.
- The demo passwords in the README can no longer be set on a real person's account, or on an admin outside this computer.
- **Fixed:** the link in an admin email opened the overview after signing in. It now opens the section it was about.
- The first admin is made with `npm run admin:create`. Running it again for the same email also lets a locked-out admin back in.
- Tested by `npm run access:test`, which tries to break in: sign-up, profile edits, every admin address, the database and tampered invitations.
- **Before this goes live:** apply migration `0044`.

## 2026-12-28 — One risk assessment card for every stage

- Pregnant, new mother, planning and parent all get the same card: how much risk, what to do now, and what it was judged from, folded away one level at a time.
- The most urgent topic leads, hers or her child's. Scores are never averaged, and a missing reading is shown as missing, never as fine.
- A child's weight, height and head are placed on the WHO standards. One that is too low says to see a health worker this week.
- The random forest runs inside the site, with no Python service. Only doctors see it, as a second opinion that cannot lower a warning.
- **Fixed:** a missing reading was shown as "the model is not running".
- **Still to do:** a doctor checks the limits this card uses, such as when a low child measurement means "this week" and how old a reading may be.

## 2026-12-28 — A full admin page

- `/admin` has a side menu: **Overview, Revenue, Users, Behaviour, Visits and safety, Plans, Licences, Reported posts, Conduct, Feedback, System**. On a phone it is a drop-down. Counts show what is waiting.
- **Revenue:** plan income, what the running plans bring in a month, visit fees, discounts, plans about to end, AI cost. An admin types the amount received when turning a plan on, and it is kept in the accounts. Visit checkout is still a demonstration, so visit fees are shown as booked, not as income.
- **Users:** search and filter every account, see its plan, payments and visits, sign it out everywhere, or suspend it with a reason and restore it later. A suspended mother also loses her SOS button until she is restored; the page says so first.
- **Behaviour:** active mothers, what they use, how far they get, who comes back week by week, and why people leave.
- **Visits and safety:** cancellations and reasons, how fast doctors answer, calls, and SOS as numbers only.
- **System:** what is switched on, the AI budget, failures, what admins decided, and a test email.
- Every chart has a table and a CSV download. Periods are 7 days, 30 days, 3 months and 12 months, in Dhaka time. Demo accounts are left out unless ticked.
- **Private:** an admin sees accounts and numbers, never what someone logs, their documents, their messages or their companion chat. The privacy text says so, and says that the days someone opened the app are kept.
- **Emails to admins** for a new plan request and a new doctor. They name nobody and link to the page.
- Active days before this release are estimated from saved entries.
- **Before this goes live:** apply migration `0043` first. Emails need `RESEND_API_KEY` and `MAIL_FROM` on the server. An admin account is made with `npm run admin:create`.

## 2026-12-28 — Care Plus can be asked for

- "Coming soon" is gone. Any mother aged 18 or over can ask for Care Plus, and an admin turns it on after payment, as with Care.
- The visit discount is a plain 10% off two consultations a month. The ৳100 limit is off the page and no longer reduces any visit.
- Care Plus is a light card with red beams, like Care's blue ones but closer together. The dark panel of dots is gone.
- The line about AI reading her log is no longer repeated under the buttons. It stays under "Good to know" on the same page.
- **Still to do before turning it on for the first mother:** a doctor or counsellor tries the companion in Bangla and English, and `COMPANION_OPENAI_API_KEY` is set on the server.

## 2026-12-27 — A doctor can set the expected delivery date

- On a patient's record, a doctor can **add, edit or take away** the expected delivery date. It is there for pregnant patients only. The server refuses it for a new mother, a parent, someone planning or someone after a loss.
- The mother sees it in the pink card, with "Set by" and the doctor's name. Her week, days to go, vaccine dates and the Guardian app all follow it.
- While a doctor's date is in use, she cannot change it herself. Her own date is kept, and comes back if the doctor takes theirs away.
- Only a verified doctor who has accepted her appointment can set it. It ends with the pregnancy, so it never touches the next one.
- **Before this goes live:** apply migration `0042` first, or the pregnancy card and the doctor's patient list will not load.

## 2026-12-27 — Pairing by code, location in an SOS, and a simpler AI switch

- **Guardians pair with an eight-digit code**, like `4827 1936`, or by scanning a QR code above it. It can be read out over a phone call. It works for 24 hours and one phone. The long links are gone; phones already paired stay paired.
- **Revoke access** on a paired guardian. Their phone stops watching, forgets her and goes back to the pairing screen.
- **Location in an SOS.** The app asks for location when the SOS screen opens and again in the countdown, and on Android shows the "turn on location" box. No app may switch location on by itself. The alert is never held back for it: if the place is found later, it is sent then, to everyone.
- **AI switch.** Hidden on Free. Asking for Care or Care Plus now counts as her yes, and says so under the button, so the switch arrives ticked. She can untick it any time. The companion keeps its own switch, off until she says yes.
- Shorter texts on the SOS, guardian and feedback screens.
- **Fixed:** an SOS with a location never reached doctors as a message, because the chat blocks links from mothers and the message had a map link. The alert in their portal did work.
- **Fixed:** guardians who had paired were never shown as paired.
- **Fixed:** the Guardian app never asked to show notifications, so on Android 13 and later a new phone sounded the alarm without the SOS screen. It now asks right after pairing.
- **Before this goes live:** apply migrations `0040`, `0041` and `0042` first, or pairing fails. Both apps are rebuilt. Guardians need the new Guardian app to pair by code, and mothers need the new MaternalCare+ app for the location box.

## 2026-12-27 — Moving plan cards

- **Care** has the drifting beams of the Log symptoms screen. **Care Plus** has the same beams in red, closer together, on a light card, and its button is red. The light passes behind the buttons, which have a white edge. The word "Plus" is red on the Plans page and in the profile. All of it stands still for people who ask their phone for less motion.
- The Plans page no longer lists the 18+ rule. The rule itself has not changed: an account under 18, or with no age, still cannot use AI, and is told why where the button would be.
- The link to the privacy text now says "See what AI reads".
- The chosen language in the header is blue.
- **Fixed:** when Care Plus ended while the companion was on, its off switch disappeared from the profile. It now stays until she turns it off.

## 2026-12-27 — The Care Plus visit discount works

- **10% off the visit, up to Tk 100, twice a calendar month**, in a paid booking. The month of chat is not discounted. The booking page shows it before she pays, her profile shows how many are left, and Admin → Plans shows the month's total.
- **The server decides the price.** Two bookings at once cannot take more than two. If the price on her screen is no longer right, nothing is booked and she sees the new one.
- A cancelled visit gives its discount back.
- Each booking keeps what she pays and the discount, so the clinician's own fee can always be worked out. **Who carries the discount is still to be decided.** The checkout is a demonstration, so no money moves.
- New migration: `0040_visit_discount`. **Not applied to the live database yet.** Without it, bookings work at full price.
- Care Plus stayed "coming soon" here; it opened on 2026-12-28.
- Checked on a local Postgres 18: plans 31 tests, models 212, none failing. Clicked through in a desktop browser at phone width. **Not tested: real companion replies, a real phone.** The APKs were not rebuilt.

## 2026-12-27 — A page for the plans, and an AI companion (not on sale yet)

- **New page `/plans`**, open to everyone, in English and Bangla: Free, Care (Tk 149) and Care Plus (Tk 499). Linked from the menu, the home page, the footer and the profile. Prices and limits come from `config/plans.js`.
- **Care Plus is "coming soon".** It is shown but cannot be asked for, except by accounts named in `PLAN_TESTERS` on the server.
- **AI companion** (`/companion`, Care Plus): a chat that listens and comforts, up to 30 messages a day, by OpenAI's GPT-6 Luna. It always says it is an AI. A reply that names a medicine or an illness, says all is well, or states something about her days that is not in her record, is not shown.
- **What the companion is given**: one JSON file of her last 14 days, one entry per day, with mood, sleep, water, symptoms, the child's day and earlier chats, already added up. No names, birth dates, measurements or private entries. She can read it in her profile.
- **Its role**: a kind older sister who listens first, takes the blame off her, and offers one small step. It may reassure her about herself, never about health.
- **Its own key and its own yes**: `COMPANION_OPENAI_API_KEY` on Render, and a separate consent, because OpenAI is a second company. Without the key the companion stays off.
- **Danger is handled by the app, not the AI.** A message recognised as self-harm, violence or an emergency is not sent to the AI and not saved. She sees who to call. After a crisis the AI does not answer for 24 hours. The rules cannot recognise every wording.
- Chats are kept for 30 days. Her doctor and guardians cannot read them; she can delete them, and they are in her data export.
- Fewer false alarms in the shared self-harm rule ("I hurt myself cooking", "can't go on holiday").
- Terms and privacy text updated, new version `2026-12-27.2`. People who already joined are not asked to agree again; their profile shows the version they accepted.
- New migration: `0039_companion`. Applied to the live database.
- Checked on a local Postgres 18 with a pretend Claude and a pretend GPT, and in a desktop browser at phone width. **Not tested: real replies (run `npm run ai:check`), a real phone, and a review by a doctor or counsellor**, which should come before Care Plus is sold.

## 2026-12-27 — AI by Claude, with plans, and a doctor in between

- **MedGemma is gone.** Claude Haiku 5.5 writes everyday suggestions and explains the vaccine and exercise plans. Claude Sonnet 5.6 writes reviews of complex cases and call summaries.
- **Rules first, always.** A symptom the rules can answer never leaves the server. One that continues, gets worse, comes back, or that the rules do not know goes to Sonnet. The full table is in `MaternalCare-WebApp/models/ai/README.md`.
- **Sonnet's review goes to her doctor, not to her.** The doctor edits it, sends it or closes it, in the Inbox. Figures that are not in her record are marked.
- **What is sent**: a day-by-day file without names, contact details or dates of birth. It is checked before each call and refused if it contains one. Self-harm, violence and other private entries are never sent. She can read the file in her profile.
- **Plans**: Free, Care (Tk 149) and Care Plus (Tk 299), with daily and monthly limits. She asks in her profile; an admin turns it on under Admin → Plans after payment. There is no online payment.
- **AI is off until she turns it on**, and only from 18. All AI stops for the month at a budget (20 US dollars unless changed).
- Infermedica, when its keys are set, now also needs her consent.
- "Self harm" typed as two words was not recognised by the rules. Fixed.
- Terms and privacy text updated, new version `2026-12-27`.
- New migration: `0038_ai_plans`. Applied to the live Supabase database on 2026-12-27. Until `ANTHROPIC_API_KEY` is set on Render, the AI stays off and everything else works.
- Verified on a local Postgres 18 with a pretend Claude: AI rules 34, plans and reviews 13, model tests 212, none failing; the API audit passes 193 checks, with the same 9 failures as before. Clicked through as mother, doctor and admin. **Not tested: a real answer from Claude** (run `npm run ai:check` once the key is set), Bangla answers, a real phone. The APKs were not rebuilt.

## 2026-12-27 — Every question answered, and edits that were being lost

- **Profile**: "Your background" is gone. Allergies and past complications are still in the care plan, the health report and the doctor's page. The hints fit each of the four categories.
- **Feedback**: the writing box is blue and gets darker when tapped. The note about doctors and SOS is removed.
- **Sign-up questions**: all of them must be answered, for planning, pregnant, new mother and parent. "None", "Not sure" or "Not measured" counts, so nobody has to invent a number. After a loss the questions stay optional.
- **Child sections** (symptoms, vaccines, growth, urgent card) show only for a new mother and a parent. An older child of a pregnant woman stays on record and comes back when her category changes.
- **Fixed: changes that were not saved.** A new height or weight was ignored when the form was reopened. A mother with a pregnancy from more than 44 weeks ago could not save her child's details at all. The dashboard could open before the save had finished and show the old dates.
- No migration. Checked on a local Postgres 18 and in a desktop browser. **Not tested: a phone, and Bangla on screen.** The APKs were not rebuilt.

## 2026-12-27 — One rule library for every health check, and help after a loss

- **All health rules in one place**, `MaternalCare-WebApp/clinical/`: 86 signs a mother can report, 68 for a child, 47 conditions, 20 dangerous pairs, and every cut-off. The server and the app read the same files, so there is no second database and symptom checks work on a weak connection. `clinical/README.md` explains it and lists what **a doctor still has to confirm**.
- **Urgent findings come first.** A red card on every tab says "Go to hospital now" or "Be seen today", why, and which number to call, in Bangla or English. Her doctors see it at the top of their list and guardians are told to help.
- **What the app does not recognise** is answered with "we could not tell", never as normal. With no recent blood pressure, risk is "not known" instead of low.
- **Typed in her own words**: English, Bangla, and Bangla in English letters, with spelling mistakes. Numbers can be typed, in Bangla digits too. Impossible values are refused with the reason.
- **Private**: thoughts of self-harm, violence at home and a few conditions are never sent to a guardian.
- **After a miscarriage or stillbirth**: new stage "Looking after you", at sign-up or from "Something has changed?" on the dashboard. The week, kicks, baby advice and expected weight all stop.
- **A new baby no longer overwrites the older child.** The older child's birthday was also filled in as the new baby's. Only the youngest child is checked by the rules.
- **Doctor's page.** One emergency showed as several "critical" lines dated by her last clinic visit. Now it is one line, dated by the reading, most urgent first. A mother who has given birth no longer counts as in her third trimester. An alert opened the first patient with that name; it now opens the right one. "Today" read "1 day ago" after noon.
- **Daily check-in on a phone**: upper pressure, lower pressure and sugar were all cut to "Bloo…". Each label now has its own line.
- Home page: "98% of maternal risks are preventable" had no source. It now gives the CDC's figure, more than 80% of pregnancy-related deaths (USA).
- New migration: `0037_care_alerts`. Applied to the live Supabase database on 2026-12-27.
- Verified on a local Postgres 18: model tests 212 of 212; rules 1,491, screens 1,465, alerts 1,468, exercise 36, vaccines 29, suggestions 20, none failing. The API audit passes 193 checks, with the same 9 failures as before. Clicked through as mother and doctor, at phone and desktop width, mostly in English and partly in Bangla. **Not tested: a real phone, real push messages, and the Python risk service's own tests** (its code did not change). The APKs were not rebuilt.

## 2026-12-26 — A call that stays on the screen, and red marks for what is new

- **Back makes the call small**: the phone's back button, a slide in from the edge, or the browser's Back. A short hint says so on a phone, on the first two calls. With a photo or the camera open, Back closes that first. On the first page of a visit, Back no longer leaves the site and drops the call.
- **Small call window**: two fingers make it larger or smaller (on a laptop, a pinch on the touchpad). The corner handle stays. On a phone it goes to the nearer side when let go, and a tap opens it full. Dragging no longer redraws the whole call at each step.
- **Leaving the app during a call.** *Android app*: the call becomes a small window over the home screen and other apps, with Mute and End call. *Browser*: a new button at the top of a video call floats the other person's picture. Safari on iPhone may not allow it for calls. If the small window is closed with its X, the phone may cut the microphone until the app is opened again.
- **Red marks**: a beating red mark on Conversation (with the number), Notes and Whiteboard when the other person adds something there, also in the small window. It goes when that part is opened. They replace the blue dots that only meant "not empty".
- When the other person opens the whiteboard, notes that are open now stay open; the whiteboard button gets a red mark.
- **Call summary on a phone** is a card of at most 80% of the screen, with its heading and buttons always in view. Back, or pulling its heading down, closes it. The report, reschedule, SOS, reason and rating dialogs could be cut off the same way and are fixed too.
- With the keyboard open, notes and conversation fill the space above it.
- **Android app rebuilt** for the live server, for the first time since 13 December, so it now has every call feature. Same signature, so it installs over the old one.
- No migration.
- Verified: model tests 212 of 212; the API audit passes 193 checks, with the same 9 failures as before. Doctor and mother side by side in headless Edge with real touch input, in English and Bangla, with a simulated call connection. The floating call was tested in the app on an Android 17 emulator. **Not tested: a real phone, a real LiveKit call, Android 11 or older, and an iPhone.**

## 2026-12-26 — Pictures and a whiteboard in the call

- **Camera, Gallery, Whiteboard** under your own notes in a call. A photo is cropped to the page, then saved as a prescription, a report, or in the notes only. Prescriptions and reports go straight onto the mother's record under the date on the paper; "notes only" stays with the call. Both sides see each picture at once. Whoever added one can remove it until a day after the call.
- The camera opens inside the page, and the call's own video pauses while it is open.
- **Live whiteboard**, also a button at the bottom of the call. Pen, typed text, eraser, undo and three colours, on a sheet headed with doctor, patient and date. Both can draw, and both see it as it happens. The doctor can save it as a prescription or report; the mother can save it to the notes. Marks not saved when the call ends are saved to the notes.
- The board is kept as a **picture of the finished sheet, not a video** of it being drawn. Neither the sound nor the video of the call is recorded.
- Call summary shows both people's pictures, and Camera and Gallery work there too.
- Pictures added in a call are also kept in the database, because Render's free disk is emptied at each restart. **Other uploads are still lost there.** Limits: 2 MB a picture, 40 a call.
- Terms updated (version 2026-12-26.2).
- **Fixed: nobody could create an account.** The previous release gave the terms a version with a day in it (2026-12-26) and the server accepted only a year and month, so every sign-up was told to agree to the terms. A model test now registers with the version the page really sends.
- New migration: `0036_call_pictures`. Applied to the live Supabase database on 2026-12-26.
- Verified on a local Postgres 18: model tests 212 of 212; the API audit passes 193 checks, and its 9 failures are the same without this change. Clicked through as doctor and mother side by side, at desktop and phone width, in English and Bangla, with a simulated call connection and camera. **Not tested: a real camera, a real LiveKit call, or drawing with a finger on a real phone.** The APKs were not rebuilt.

## 2026-12-26 — Calls that shrink, shared live notes, and summaries of what was said

- **Small call window.** The new button at the top left, the browser's Back and the phone's back button shrink the call to a window that can be dragged, resized from its top-left corner (or with arrow keys) and opened full again. The page behind stays usable, and the call goes on when moving to another page, such as booking. Calls now live above the routes in `App.tsx`.
- **Two tabs in the call.** *Notes*: their own on top, the other person's below, as they type. *Conversation*: messages to each other, with an unread count. Both go over the call's own connection and are saved on the server, which is also asked every 5 s.
- **Notes are shared from now on**, live and afterwards. Notes on calls made before migration `0035` were promised private and stay private. Summaries stay private.
- **Summary of the whole call.** Made from what was said, both people's notes and the messages, in Bangla or English. Each browser turns only its own microphone into text, so the speaker is known. Two routes: our server with a speech-to-text key, or Chrome/Edge on a computer without one. The call screen shows whether it is on, with a switch and a Bangla/English choice.
- **Call summary screen.** My notes on the left, the other person's on the right, then the conversation and what was said. It saves by itself: before, closing without pressing Save lost the changes. The mother's summary has a new heading, "What I told the doctor".
- Speech to text now defaults to `gpt-transcribe`; OpenAI switches `whisper-1` off on 2027-02-26. `OPENAI_API_KEY` alone covers speech and summary; `SUMMARY_API_*` picks another service.
- Her data export includes her calls: her notes and summary, messages and words, not the doctor's. Terms updated (version 2026-12-26).
- New migration: `0035_call_sharing`. Applied to the live Supabase database on 2026-12-26.
- Verified on a local Postgres 18: model tests 202 of 202. Clicked through as doctor and mother side by side, at desktop and phone width, with a simulated call connection and stand-ins for the speech and AI services. **Not tested: real Bangla speech through a real service or Chrome's recogniser, and the Android app** (the APKs were not rebuilt).

## 2026-12-26 — Calls from the doctor only, hidden ratings, day-by-day history, smaller uploads

- **Calls.** Only a doctor can start one, by video or audio; the mother's "Ask for a call" button is gone. New green screens: incoming call (white Accept with a blue phone, white Decline), a full-screen camera and microphone request, and the call itself. Capture asks for 1280×720 at 30 fps and 48 kHz sound with echo cancelling, noise suppression and voice isolation. When a call ends, **Call summary** opens on both sides, drafted from that person's own notes. Calls are not recorded or transcribed.
- The plain draft (without MedGemma) now splits a paragraph into sentences before sorting them under headings.
- **Sign-in.** A wrong email or password now says so; an empty form asks for what is missing. The box no longer shrinks after a correct sign-in: the portal's code is loaded before the form is replaced.
- **Moderation moved to admins.** Clinicians no longer have the tab or the API. The admin page has Licences, Reported posts, Conduct and Feedback. Community and terms texts changed to match.
- **Hidden ratings.** A mother can rate her doctors and a doctor their patients: 1 to 5 stars, what went wrong, a comment. Only an admin sees them, under Conduct. The person rated is never told.
- **Full overview, day by day.** A near full-page history opened from the patient drawer: a road of days with symptoms, readings, visits, calls, messages' photos, prescriptions and reports from both sides. Symptoms by day are kept from now on; earlier days were overwritten at each save and cannot be recovered.
- **Uploads.** Images of any common format, HEIC and TIFF included, become a JPEG of a few hundred KB in the browser. Prescriptions and reports are also cropped to the page when its edges are clear, with "Whole photo" one tap away. Vaccination cards are compressed but not cropped, because they are filed without a preview. JPEG because the PDF health report can only embed JPEG and PNG. New packages: `libheif-js` (LGPL-3.0) and `utif` (MIT).
- Fixed: a doctor's upload over 256 KB was rejected.
- New migrations: `0031_call_kind`, `0032_conduct_ratings`, `0033_symptom_days`, `0034_rls_everywhere` (row level security on all tables, 7 had been missed; 21 foreign-key indexes). All four were applied to the live Supabase database on 2026-12-26.
- `db/create-admin.js` now asks for the database address and the password, and shows neither.
- Verified on a local Postgres 18: model tests 182 of 182. The API audit passes 193 checks; its 9 failures also occur without this change. Clicked through as doctor, mother and admin, at desktop and phone width. The connected call screens were checked with a simulated connection, so **real sound and picture were not tested**: that needs LiveKit. The Android APKs were not rebuilt.

## 2026-12-26 — A video call option on every booked consultation

- Mother: each confirmed upcoming consultation (Doctor tab, "Your requests") says that the doctor will call her here at the time of the visit. If the doctor has no account here, or video calls are not set up, the row says so.
- Doctor: a call button in each patient chat, on accepted appointments in the Inbox, and on the "starting soon" card. The card suggests pasting a Meet or Zoom link only while video calls are not set up.
- Appointments from the API carry `doctorCanCall` (the clinician has an account and is verified).
- Live site: migrations `0029_video_calls` and `0030_feedback` were applied to the Supabase database today. **LiveKit is not configured on Render**: `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` must be set there before any call can start.
- Verified locally with a doctor and a mother signed in side by side: starting, ringing and accepting. Also with LiveKit unset. Video and sound were not re-tested, as no LiveKit server was running.

## 2026-12-26 — Feedback to the admin, and one care team

- New **Give feedback** button in the mother's profile, just above Health report. She picks what it is about (not working, an idea, something she likes, something else) and writes 10 to 1,000 characters. The form says that her name and email go with it and that her doctor does not see it. Ten an hour per account.
- The admin page has two sections, **Clinician licences** and **Feedback**. Feedback shows an unread count, who sent it and when, and "Mark as read"; read items stay under All.
- New: migration `0030_feedback.sql`. **Apply it before deploying**, or sending feedback fails. Feedback is in her data export and is deleted with her account.
- Fixed: "Your care team" in the profile listed fewer doctors than "Talk to your doctor". The two had separate queries, and the profile's left out every doctor without a login account; it also read `doctors.hospital`, which migration 0008 drops, so on a fresh database it failed. Both now use `doctorModel.careTeamFor`, and the API audit checks that they match.
- Verified on a fresh local Postgres 18: sending, reading and marking as read in the browser, plus the API audit and model tests. The audit's 9 failures and the model tests' 2 also occur without this change. The Android APK was not rebuilt.

## 2026-12-13 — Video consultations (LiveKit)

- Only a clinician can start a call, and only to a patient under their care: a verified doctor and a mother with an accepted or completed appointment and no ended care relationship (the same rule used for assigning tasks). The server checks this on `POST /api/calls`, and no other route creates a call. A mother gets a LiveKit token only by answering a call that rings for her, and it is for that call's room. Tokens last 10 minutes, cannot create rooms and can publish only camera and microphone. Room names are random.
- Doctor side: a green video button in the patient record's header, a "Start video call" button in Overview and a new **Calls** tab (call button plus past calls with your notes), and a "Call" chip on today's schedule for each accepted visit, which links the call to that appointment.
- Mother side: a full-screen incoming-call card over any page, showing the doctor's name and specialty, a ring countdown, Accept and Decline, a soft ringtone made in the browser and vibration. A push notification ("Dr. X is calling") opens `/mother?call=ID`. Her dashboard checks every 4 s while it is visible. A **Video consultations** card in the Doctor tab lists her calls.
- Call screen: the other person full-screen and your own picture in a draggable corner, with a timer, connection-quality bars and a "Private call" badge. Controls for mute, camera, camera flip (when there are two cameras), notes and end call. It handles ringing, waiting, reconnecting, the other side dropping, blocked camera or microphone, a browser that needs a tap before sound, and a Reconnect button. It keeps the screen awake and warns before the tab is closed. The video code (livekit-client) is a separate chunk, loaded only when a call starts.
- Notes and summaries are private to each side: one row per call and person. Notes save a second after typing stops, and again on hang-up. After a call that connected, each side gets a wrap-up showing their notes and summary. "Draft from my notes" sorts the lines under headings: Reason, Findings, Advice given and Follow-up for the doctor; What the doctor said, What I need to do and Questions for next time for the mother, in English or Bangla. With MedGemma configured, an AI draft is used instead and labelled as such. Either way, nothing is saved until Save. Past calls reopen the same editor.
- A green "Call in progress · Rejoin" bar appears after a reload or on a second device. Ringing calls become *missed* after 45 s and abandoned calls end after 4 h. Both are settled whenever the calls are read, so no scheduler is needed. One live call per doctor and per mother is enforced by the database.
- Headers: `Permissions-Policy` now allows the camera on this site (`camera=(self)`; it was `camera=()`), and the CSP `connect-src` allows the LiveKit host. Android already declared CAMERA, RECORD_AUDIO and MODIFY_AUDIO_SETTINGS, and Capacitor asks for them when the call screen opens.
- New: migration `0029_video_calls.sql` (tables `video_calls`, `video_call_notes`, RLS on and grants revoked like the rest). Settings `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (in `.env.example` and in `render.yaml` as `sync: false`). Unset, the call buttons say "not set up" and nothing else changes.
- Verified: all migrations and the seed applied to a fresh local Postgres 18. A 47-check API script covered the role and care checks, busy and duplicate calls, another mother reading, answering or seeing notes, token claims, answer, rejoin, decline, cancel, end, private notes, summary drafts in English and Bangla, and history flags. The UI was clicked through with a doctor and a mother signed in at the same time: call button, incoming card, accept, in-call notes, hang-up, wrap-ups on both sides, draft and save, history card, schedule chip. Also `tsc -b` and `vite build`. Real media: run against the official `livekit-server` 1.14.0 in dev mode with a fake camera and microphone in each browser. Each side received the other's 640×480 video at the full 15 fps and a live audio track. Mute and camera-off showed on the other side, and the camera came back when turned on again. Hanging up closed the room through `DeleteRoom` and opened both wrap-ups. Not tested on a phone or across real networks (NAT, mobile data).
- Not included: ringing a phone whose app is closed. That needs native push (FCM) and a call-style notification. Today the call reaches a phone through web push and through the open app.

## 2026-12-13 — Appreciation notes ("A note for you")

- New popup on the mother dashboard: warm, emoji-led notes in English and Bangla. It opens by itself once a day, about a second after the dashboard loads, and again whenever the top note changes (a new alert, a new milestone). A 💌 button beside the notification bell reopens it, with a dot while today's note is unread. Each note has its own chip (Milestone, Take care, Weather, Just for you) and is paged with Next / Thank you.
- Notes are chosen on the device from data the dashboard already has, in this order: an emergency or critical reading or an urgent symptom (one calm note that points to the on-screen steps and her doctor); a reading in the warning band (BP, glucose, temperature) or a hard symptom day (high or severe, or 3+ days); pregnancy weeks 8/12/14/20/24/28/32/36/37/40 and a child milestone ticked off in the last 7 days; today's weather; and one everyday note, which changes each day.
- Weather: new `GET /api/weather?lat&lng` (models/weatherModel.js) proxies Open-Meteo, with no key needed. Coordinates are rounded to one decimal (about 11 km) both in the app and on the server, results are cached for 30 minutes, and nothing else is sent. The app asks for location only when she taps "Add today's weather to my notes", or uses it quietly if she already granted it (e.g. for SOS). Open-Meteo's free tier is for non-commercial use; a commercial launch needs their paid plan or another provider.
- Widgets: the snapshot carries today's top note (`highlight`, valid until local midnight). The Daily mix shows it as its message line, before any tap and on every fourth tap after. A moment for you shows the full note. The preview on the dashboard follows the same rule (`messageFor` in lib/widget.ts).
- Verified: frontend `tsc -b` and `vite build`, Android `compileDebugJavaWithJavac`, and a scripted check of the note order on sample cases, in English and Bangla. Not tested on a device.

## 2026-12-13 — Review of the 2026-12-11 changes

- Fixed: refreshing the widgets drew the Daily mix layout into the Pregnancy week, Today's care and A moment for you widgets, replacing them on every app update. Each focused widget now redraws with its own layout.
- Fixed: the Pregnancy week widget showed the baby-size line from an older week; it now shows it only when the snapshot is for the current week, as the Daily mix does.
- Fixed: live news cards passed a thumbnail name (`generic`) that has no drawing, which would crash the news card once an article loaded. Thumbnails are now chosen from the headline and are still drawn locally. Publisher images are not loaded, so no third party learns which stories she sees.
- Fixed: the two TypeScript errors listed under "Verification" below came from the news change itself (the type of the reason label and the thumbnail name). Both frontends now typecheck and build.
- Restored the gradient "Healthier Start" highlight in the landing headline, which the translation change had removed. It is now split into translatable parts.
- News backend: a provider that fails is retried after 2 minutes instead of being cached as down for 15. NewsData `timeframe` is now 48 hours, the most the free plan allows.
- The news card no longer shows "end of the recent stories" under an empty or loading state.
- Verified: web frontend `tsc -b` and `vite build`, Guardian `tsc -b`, and `compileDebugJavaWithJavac` for both Android apps, which also links the widget layouts and manifests. Not tested on a device.

## 2026-12-11 — Android home-screen widgets

- Reworked the MaternalCare+ Daily mix widget’s spacing, type hierarchy, icon sizing, and message card so it reads as a designed glance card instead of a plain list.
- Added three focused MaternalCare+ launcher widgets: Pregnancy week (trimester/progress/baby size), Today’s care (next reminder/weekly reading), and A moment for you (a time-sensitive supportive message). The in-app widget card can request each type from Android’s pin sheet.
- Added two Guardian launcher widgets: Her wellbeing (pregnancy week, status, latest blood pressure) and SOS & call (active SOS state and a tap-to-dial emergency contact). Added setup guidance to the Guardian dashboard.
- Guardian widget snapshots contain only the fields shown by the widgets. Dashboard refreshes update the cached snapshot; the existing background SOS watcher refreshes the alert state and its last-checked time.
- Registered the widget providers, layouts, previews, descriptions, and Android launcher entries in both APKs. Added implementation notes to `MaternalCare-App/README.md`.
- Verification: all 60 Android XML files parsed. APK builds could not run because Java is unavailable. Guardian frontend build could not start because its local TypeScript dependency is missing. MaternalCare frontend TypeScript build reached compilation but stopped on existing errors in `CommunitySection.tsx` and `data/reading.ts`.

## 2026-12-11 — Multi-provider, personalized health news

- Replaced the hard-coded trending-story feed with an authenticated backend endpoint that merges current results from GNews and NewsData.io, deduplicates by article URL, and caches the combined response for 15 minutes.
- Queries use only broad care-stage topics, Bangladesh, and the selected language. The browser ranks returned headlines against the mother's symptoms, pregnancy week, age, blood group, and hydration without sending those details to either provider.
- Added source attribution, publication-relative timestamps, graceful partial-provider/empty states, and a Bangla/English setup guide.
- Live articles require server secrets `GNEWS_API_KEY` and `NEWSDATA_API_KEY`; until configured, the news card reports that feeds are not configured.
- Added both secrets as deployment environment settings in `render.yaml`.
- Setup details: [NEWS_FEED_SETUP.md](NEWS_FEED_SETUP.md).

## 2026-12-11 — Vitals update button

- Renamed the daily check-in action to “Update all Vitals.”
- Replaced the small text link with the existing large primary gradient button style, adding activity and forward icons and responsive wrapping to match the dashboard’s glass-card/brand visual system.
- Added the button label to both English and Bangla catalogs.
- Smartwatch integration is not included in this change; the current site has no health-platform connector.

## 2026-12-11 — Vaccination record revisit delay

- Removed the vaccination record component's extra fetch on every mount. It now receives the vaccination rows and stats already fetched by the mother dashboard.
- Kept updated rows and stats in the dashboard state after marking a dose, undoing it, or filing/removing a card, so switching tabs away and back reuses the current data.
- The record still shows a loading state until the dashboard request completes, and retries from the server after a card is removed.

## 2026-12-11 — Keep visited dashboard tabs mounted

- Mother and clinician dashboards now mount each tab the first time it is opened, then hide it when another tab is selected instead of destroying its card tree.
- This preserves loaded card data and local UI state while moving between dashboard tabs. Unvisited tabs remain unmounted, so their requests are deferred until needed.
- Paused the clinician message upcoming-visit poll while its requests tab is hidden; it resumes when that tab is active.
- Refreshes the mother community feed and clinician requests/messages when their retained tabs become active, keeping cached content visible during the refresh.
- Returning to a tab in the same open dashboard should be immediate. A full page reload or leaving the dashboard route still starts a fresh page session.

## 2026-12-11 — Bangla localization foundation

- Made the Bangla catalog require every key in the English catalog, so adding a translated UI key without its Bangla entry is a TypeScript error.
- Removed the beta/partial-translation badge and copy from the language switch.
- Routed the shared site navigation and Android app download labels through the language catalog.
- Routed the landing page hero headline, description, and calls to action through the language catalog.
- Confirmed that some generated care, risk, exercise, and vaccine responses already receive the saved account language from the server.
- Remaining work: migrate the other pages and components that still contain hard-coded English, and localize remaining dynamic content sources. This patch establishes the catalog rule; it does not yet make every website line Bangla.
- A source scan found English JSX text in 71 of 101 frontend TSX files (1,033 text nodes), so the remaining interface migration is substantial and visible in the codebase.

### Guidance for new content

- Add interface text as a stable key in `MaternalCare-WebApp/frontend/src/i18n/en.ts` and its Bangla value in `bn.ts`, then render it with `useT().t(...)`.
- For server-generated advice, pass the account's `language` through the API/model and ask the generator for that language. For authored/seeded content, keep a translated field per locale and choose it at read time.
- Preserve names, user-entered text, identifiers, and numeric measurements; localize their labels and surrounding sentences.
