# Live health news feed

The `/api/community/news` endpoint merges recent Bangladesh health stories from GNews and NewsData.io. Either one is enough. Add it as a server-side secret to the deployment environment:

- `GNEWS_API_KEY`
- `NEWSDATA_API_KEY`

Do not put these keys in frontend variables or commit them. NewsData.io is asked first; GNews only when it gives no answer.

## Once a day

Mothers are in 25 groups, five for each stage (`GROUPS` in `models/newsModel.js`), chosen on our server from their own records. Each morning at 6:00 Dhaka time a new news day begins. The server fetches each group's stories in Bangla and English and puts them in `news_stories` in place of the day before's. Everyone in a group is then given the same stories: five each, or three and two for a mother in two groups. Nothing is fetched again that day.

That is 50 requests a day, and up to 100 when Bangladesh has few stories and the whole world is asked, however many mothers there are. They are spread over about an hour, because the free plan takes 30 requests in 15 minutes. A mother who opens the app before her group's turn brings it forward.

No scheduler is needed. The server looks every ten minutes, and on start, for groups that do not have today's stories. A server that was asleep in the morning catches up when somebody opens the app. If a service gives nothing new, the last stories stay for at most three days.

Headlines about deaths, killings and accidents are left out. After a loss, so is everything about pregnancy, birth and babies.

Provider requests include only a subject, the country, and the language. No reading, symptom, name or account goes to a provider. Pregnancy week, age and blood group only reorder the five stories in her browser.

## Pictures

The server fetches each story's picture from its publisher, makes it small (about 5 KB) and keeps it in `news_pictures`. The app gets it from us, so a publisher does not learn who is shown which story. A picture is deleted with its story. A story without one, or whose picture cannot be fetched, shows a drawing, and so does every story for a mother after a loss, because a photo cannot be checked for babies.

The pictures belong to their publishers. They are shown small, with the publisher's name and a link to the story. Check the publishers' and the news service's terms before the app is used commercially.

The free plans are 12 hours behind and have daily limits: 100 requests on GNews, 200 on NewsData.io. GNews does not allow its free plan in a commercial product (checked 2026-12-29). Review each provider's current terms and select plans suitable for the intended deployment before enabling the feed publicly. The app displays provider headlines and short descriptions with attribution and links to the publisher; it does not present them as medical advice.
