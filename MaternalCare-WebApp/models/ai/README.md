# Who answers: the rules, Haiku, Sonnet or GPT

The rules in `clinical/` always go first. They run on every save, for everybody, on every plan, and they alone decide how urgent something is. No AI answer can change, delay or soften them.

| What she logged | Who answers | What leaves the server |
|---|---|---|
| Nothing wrong | Rules | Nothing |
| A symptom the rules know, new and not getting worse | Rules | Nothing |
| An emergency ("go to hospital now") | Rules | Nothing |
| Self-harm, violence and other private matters | Rules | Nothing, ever |
| Water, sleep, mood, a child's feeds and sleep | Rules, then **Claude Haiku 5.5** adds ideas | 14 days of those logs |
| A photo of a prescription, after a yes of its own | **Claude Sonnet 5.6** copies it into a list **for her to check** | The photo, with what is printed on it |
| Test reports, after a yes of their own (Care Plus) | **Claude Sonnet 5.6** copies the results into a list **for her to check** | The pages, with what is printed on them |
| A message to the companion (Care Plus) | Rules first, then **GPT-6 Luna** (OpenAI) | That chat, and one file of her last 14 days |
| Something complex (below) | Rules, then **Claude Sonnet 5.6** writes a review **for her doctor** | 30 days of symptoms and readings |

## What makes a case complex

- The rules do not recognise the words.
- It continues: 3 days for something that needs a check, 7 days for a small thing, 14 when it is mild.
- It is getting worse, or it has come back 3 times in 3 weeks.
- Three or more symptoms at once.
- A symptom together with a condition such as diabetes.
- Readings outside their range on 2 or more days in two weeks.

The same case is not sent again for 7 days unless it changes. The code is `router.js`.

## Why a doctor reads Sonnet's review first

Anthropic's usage policy asks for a qualified person to check advice about one person's symptoms before that person gets it. The doctor edits the message, sends it, or closes the case. She sees only what the doctor sent. With no doctor in the app, Sonnet is not asked and she is told to book one. If Sonnet cannot be reached, the doctor still gets the case with the rules' reasons.

## Reading a prescription

`prescription.js` asks Sonnet to copy the paper into a fixed form. It is told to copy, never to advise, and to mark what it could not read instead of guessing. `models/prescriptionModel.js` does the rest.

1. She adds a photo or PDF. If her plan has readings left and she has said yes, it is read and the list appears under the picture. The server keeps nothing of it.
2. She changes a name, crosses a line out, or turns a reminder on or off. A line that was hard to read, has no number of days, is finished, or is only "if needed" starts without a reminder.
3. **Add to record** saves the paper, its list (`prescription_readings`) and the reminders together, or none of them. A diagnosis the rules know goes to her conditions; blood pressure, weight, temperature and pulse go to her readings. From there the rules use them as if she had typed them.
4. A popup shows what was taken, the bell keeps it until she opens it, and her phone gets a notification that names no medicine.

Deleting the paper takes back the condition it added. Her reminders stay.

**What the AI is told afterwards** is in `prescribed.js`, only while her yes stands. Haiku gets the names of current medicines and exercises, so that no idea goes against them. Sonnet gets the whole list for the doctor's review. The companion gets none of it. HIV medicines and other private matters go to neither.

**No advice on medicines.** Both prompts forbid it, and the app checks: a suggestion to her, or a draft message to her, that speaks of a medicine or uses the name of one of hers is dropped. That covers "take it", "leave it" and "did you miss it?".

## Reading a test report

`report.js` asks Sonnet to copy the results, `models/reportReadingModel.js` does the rest. It differs from a prescription because a report has many pages:

1. The papers are filed first. Those added together are one reading (`report_readings`), up to 20 files and about 60,000 tokens. Bigger ones are only filed.
2. The reading goes on in the background, one at a time on the server, and she can leave. If the server restarts meanwhile, the reading counts as failed after 15 minutes and she can try again.
3. She gets a notification that names no result, checks the list, corrects or crosses out, and confirms. Until then nothing is used. After 30 days without an answer, what was read is deleted.
4. Results that fit a column of `vitals` go there, on the day of the test, if she leaves them ticked. They must have the right unit, be possible, be less than a year old and be hers, not a child's.

"Below" and "above" come from the range printed on the paper, worked out by the app where it can be. No text says what a result means. The sex of an unborn baby is dropped: telling it is against the law in Bangladesh.

**What the AI is told afterwards** is in `reported.js`, only while her yes stands. Sonnet gets the results for the doctor's review. Haiku gets no result, only kinds of food that fixed rules picked, and a suggestion that mentions a test or a report is dropped. The companion gets nothing. HIV, syphilis, hepatitis and similar results go to nobody.

## The companion

A chat that listens and comforts (`companion.js`, `models/companionModel.js`). It runs on OpenAI's GPT-6 Luna, with a key and a yes of its own. It is not a doctor or a counsellor: OpenAI's usage policy wants a licensed person involved in advice that needs a licence. The screen always says it is an AI.

1. The rules, and extra phrases people use in a chat, read each message first. Self-harm, harm to a baby, violence or an emergency: nothing is sent, nothing she wrote is kept, and she sees who to call.
2. GPT says with every reply whether it senses danger the words did not show. If it does, its reply is thrown away and she sees the same help.
3. A reply that names a medicine or an illness, says all is well, or states something about her days that is not in the file, is asked for once more and then dropped.

**Its role** is `SYSTEM` in `companion.js`: a kind, steady older sister who listens first, takes the blame off her, points to one true good thing, and then offers one small step or one gentle question. It may reassure her about herself ("you are not failing"), never about health ("your baby is fine"), because it cannot know that.

**Its file** is `companion()` in `record.js`:

| Part | What is in it |
|---|---|
| `now` | Date, weekday, part of the day |
| `about` | Her stage or week, age band, first pregnancy or not, the child's age in months |
| `lately` | The days added up: averages against the target, this week against last week, moods, hard days in a row, symptoms now, how urgent the app's rules said it is |
| `days` | 14 entries, oldest first. Each has that day's mood, sleep, water, symptoms, the child's day, and what she and the companion wrote |

Left out: names, contact details, birth dates, measurements such as blood pressure, conditions, and private entries. With each reply GPT lists the entries it used, and the app checks each one against the file. After a wrong one it gets a second try without her days.

After a crisis the AI does not answer for 24 hours. After a pregnancy loss it does not answer at all. Nobody is told by the app. Chats are kept for 30 days and only she can read them.

No list and no model catches everything. **Before an admin turns Care Plus on for the first mother, a doctor or counsellor should try it in Bangla and English**, including the 24-hour rest and the help texts. They ask for Care Plus on the Plans page and an admin turns it on for them.

## When the AI is not asked

No key, the Free plan, her switch off, under 18 or age unknown, after a pregnancy loss, fewer than two logged days this week, today's limit reached, or the month's budget spent. The rules carry on as usual.

## The file that is sent

One entry per calendar day, in order, with days she did not log marked as such, units, targets and averages (`record.js`). Her name, contact details, date of birth and her child's name are never in it. `claudeClient.js` and `openaiClient.js` look through each file before it goes and refuse to send it if they find one of them. Photos of prescriptions and reports are the exception: nobody can look through a picture, so each has a yes of its own that says that everything printed on it is sent. She can read the file herself under "Your plan" in her profile.

## Checking the answer

- `everyday.js` drops a suggestion with a number that is not in her record, a subject that is not allowed, a medicine, or a link.
- `review.js` marks figures that are not in the record, for the doctor to see.

These checks catch invented figures. They cannot catch every wrong sentence, which is why every AI text is labelled.

## Plans

Prices and limits are in `config/plans.js`, and the public page is `/plans`. Its consultation discount (10% off the visit, twice a calendar month) is taken off in `appointmentModel.bookPaid`; the booking keeps both what she pays (`fee_bdt`) and the discount (`discount_bdt`). A cancelled visit gives its discount back. It needs migration 0040. There is no online payment: she asks, an admin turns the plan on under Admin → Plans.

**The switch.** On Free she does not see "Let AI read my log", and nothing is sent. Asking for a paid plan from Free is her yes: the Plans page says so, and the switch is on when the plan starts. She can turn it off at any time. Asking again from a paid plan leaves the switch as she has it. If the request is withdrawn or declined while she is on Free, the yes goes too. The companion is a second company, so it keeps its own switch, off until she turns it on.

## Checks

- `npm run insights:test`: routing, privacy and answers, with no database and no network
- `npm run ai:test`: consent, limits, budget and the doctor's step, on a local database
- `npm run prescriptions:test`: from the photo to the reminders, with a pretend Claude, on a local database
- `npm run reports:test`: the same for test reports
- `npm run ai:check`: real questions to each model about a made-up mother; needs `ANTHROPIC_API_KEY` for Claude and `COMPANION_OPENAI_API_KEY` for the companion
