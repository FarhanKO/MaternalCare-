# Live health news feed

The `/api/community/news` endpoint merges recent Bangladesh health stories from GNews and NewsData.io. Either one is enough. Add it as a server-side secret to the deployment environment:

- `GNEWS_API_KEY`
- `NEWSDATA_API_KEY`

Do not put these keys in frontend variables or commit them. The endpoint caches merged results for three hours, which keeps within the free plans' daily limits. If one provider is unavailable, stories from the other are still returned.

Provider requests include only a broad care-stage topic, Bangladesh as the country, and the selected display language. Symptoms, pregnancy week, age, blood group, hydration and other personal health data are used only in the browser to reorder the returned stories.

The free plans are 12 hours behind and have daily limits: 100 requests on GNews, 200 on NewsData.io. GNews does not allow its free plan in a commercial product (checked 2026-12-29). Review each provider's current terms and select plans suitable for the intended deployment before enabling the feed publicly. The app displays provider headlines and short descriptions with attribution and links to the publisher; it does not present them as medical advice.
