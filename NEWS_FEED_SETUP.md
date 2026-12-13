# Live health news feed

The `/api/community/news` endpoint merges recent Bangladesh health stories from GNews and NewsData.io. Add both server-side secrets to the deployment environment:

- `GNEWS_API_KEY`
- `NEWSDATA_API_KEY`

Do not put these keys in frontend variables or commit them. The endpoint caches merged results for 15 minutes. If one provider is unavailable, stories from the other are still returned.

Provider requests include only a broad care-stage topic, Bangladesh as the country, and the selected display language. Symptoms, pregnancy week, age, blood group, hydration and other personal health data are used only in the browser to reorder the returned stories.

The providers' free plans may delay articles and have usage limits. Review each provider's current terms and select plans suitable for the intended deployment before enabling the feed publicly. The app displays provider headlines and short descriptions with attribution and links to the publisher; it does not present them as medical advice.
