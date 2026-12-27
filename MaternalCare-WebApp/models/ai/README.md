# Who answers: the rules, Haiku or Sonnet

The rules in `clinical/` always go first. They run on every save, for everybody, on every plan, and they alone decide how urgent something is. No AI answer can change, delay or soften them.

| What she logged | Who answers | What leaves the server |
|---|---|---|
| Nothing wrong | Rules | Nothing |
| A symptom the rules know, new and not getting worse | Rules | Nothing |
| An emergency ("go to hospital now") | Rules | Nothing |
| Self-harm, violence and other private matters | Rules | Nothing, ever |
| Water, sleep, mood, a child's feeds and sleep | Rules, then **Claude Haiku 5.5** adds ideas | 14 days of those logs |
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

## When the AI is not asked

No key, no plan, no consent, under 18 or age unknown, after a pregnancy loss, fewer than two logged days this week, today's limit reached, or the month's budget spent. The rules carry on as usual.

## The file that is sent

One entry per calendar day, in order, with days she did not log marked as such, units, targets and averages (`record.js`). Her name, contact details, date of birth and her child's name are never in it. `claudeClient.js` looks through each file before it goes and refuses to send it if it finds one of them. She can read the file herself under "Your plan" in her profile.

## Checking the answer

- `everyday.js` drops a suggestion with a number that is not in her record, a subject that is not allowed, a medicine, or a link.
- `review.js` marks figures that are not in the record, for the doctor to see.

These checks catch invented figures. They cannot catch every wrong sentence, which is why every AI text is labelled.

## Plans

Prices and limits are in `config/plans.js`. There is no online payment: she asks, an admin turns the plan on under Admin → Plans.

## Checks

- `npm run insights:test`: routing, privacy and answers, with no database and no network
- `npm run ai:test`: consent, limits, budget and the doctor's step, on a local database
- `npm run ai:check`: one real question to each model about a made-up mother; needs the key
