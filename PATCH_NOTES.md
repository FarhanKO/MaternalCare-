# Patch notes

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
