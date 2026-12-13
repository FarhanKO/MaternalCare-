# Patch notes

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
