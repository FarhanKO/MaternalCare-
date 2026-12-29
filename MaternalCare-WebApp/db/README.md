# The MaternalCare+ database

How this database is built, why it is shaped the way it is, and how to
recreate it from nothing.

For connection strings and Supabase settings, see **[SETUP.md](SETUP.md)**.
This file is about the *design*.

---

## At a glance

| | |
|---|---|
| Engine | PostgreSQL 17 (Supabase, region `ap-southeast-2`) |
| Driver | [`pg`](https://node-postgres.com) 8.23 — a connection pool, no ORM |
| Tables | 40 in the `public` schema |
| Foreign keys | 63, every one with an explicit `ON DELETE` rule |
| Check constraints | 65 |
| Unique constraints / indexes | 8 table-level, plus 9 partial unique indexes |
| Non-primary-key indexes | 82 |
| Built by | the numbered migrations in `db/migrations/` (54 so far) |

There is no ORM. Models issue SQL directly through `config/db.js`, which is a
thin wrapper over `pg` providing `sql()`, `one()`, `run()` and `tx()`. The
reason is that the domain logic here is mostly *aggregate* — "her last six
weeks of blood pressure, with the out-of-range ones flagged" — and that is
clearer as a query than as an object graph.

---

## How it was built

### 1. It started on SQLite

The first version used Node's built-in `node:sqlite`. That was quick to get
moving, but three things did not survive contact with real requirements:

- **SQLite has no real types.** Every date was `TEXT`, every flag `INTEGER`.
  Nothing stopped `'yesterday'` being stored in a date column.
- **Foreign keys were declared but not enforced** unless every connection set
  `PRAGMA foreign_keys=ON`. Orphan rows were possible, and happened.
- **It is a single file on one machine**, which rules out the clinician and
  the mother being on different devices at the same time.

### 2. The port to PostgreSQL

`0001_initial_schema.sql` is the port. Three things changed deliberately
rather than being copied across:

- **Real types.** `DATE`, `TIMESTAMPTZ`, `BOOLEAN`, `REAL`.
- **Enforced foreign keys**, each with a stated delete rule.
- **`CHECK` constraints** on every column with a fixed set of values.

The API contract did *not* change. `config/db.js` registers type parsers so
`DATE` still arrives as `'YYYY-MM-DD'` and `TIMESTAMPTZ` as an ISO string —
exactly what the React client and the Guardian app already parsed. `BIGINT`
(what `count(*)` returns) is parsed to a JS number, because every count in
this app is small and every caller expects one.

```mermaid
flowchart LR
    A["SQLite<br/><small>node:sqlite, one file</small>"] -->|0001| B["PostgreSQL<br/><small>real types, enforced FKs</small>"]
    B -->|0002| C["Locked down<br/><small>RLS + grants revoked</small>"]
    C -->|0003 – 0016| D["Feature migrations<br/><small>payments, chat, SOS,<br/>moderation, auth</small>"]
```

### 3. Locking it down (`0002`)

Supabase publishes the `public` schema through PostgREST, reachable with the
**anon key — which is public and ships inside client bundles.** With RLS off,
that key would read every patient record in this database.

This app never uses PostgREST. It connects as the table owner over `pg`, and
owners bypass RLS, so enabling RLS with no policies closes the REST door
completely while leaving the application untouched. Migration `0002` does both
halves:

```sql
-- every table gets RLS, denying by default
ALTER TABLE public.<t> ENABLE ROW LEVEL SECURITY;

-- and the PostgREST roles lose their grants entirely
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
```

Verified current state: `anon` and `authenticated` hold **no privileges on any
table**. Only `service_role` does, and that key never leaves the server.

### 4. Feature migrations (`0003`–`0016`)

Each numbered file adds one capability. They are applied in filename order and
are never edited after the fact — a mistake is corrected by a new file.

| Migration | Adds |
|---|---|
| `0003_paid_appointments` | fee, payment method and reference on appointments |
| `0004_plans_and_chat` | consultation plans, post-visit chat windows |
| `0005_daily_checkin` | `daily_logs` — one row per mother per day |
| `0006_vaccination_cards` | scanned cards linked to vaccination rows |
| `0007_doctors_register` | self-registration fields for clinicians |
| `0008_drop_hospitals` | removes the hospital directory *(never ran on the live database; `0045` finishes it)* |
| `0009_content_reports` | community moderation queue |
| `0010_reschedule_and_termination` | `appointment_changes`, `care_terminations` |
| `0011_maternal_heart_rate` | `vitals.heart_bpm`, distinct from the fetal rate |
| `0012_language` | `users.language` (`en` / `bn`) |
| `0013_child_daily_log` | `child_logs` — the child's daily row |
| `0014_vaccinations_per_user` | gives `vaccinations` an owner *(see below)* |
| `0015_authentication` | `users.password_hash`, the `sessions` table |
| `0016_accounts_and_doctor_links` | links `doctors` to clinician accounts |

`0017`–`0028` are described in the comment at the top of each file. The latest:

| Migration | Adds |
|---|---|
| `0029_video_calls` | `video_calls`, `video_call_notes` |
| `0030_feedback` | `feedback` — what users write to the admin |
| `0031_call_kind` | `video_calls.kind` (`video` / `audio`) |
| `0032_conduct_ratings` | `conduct_ratings` — hidden ratings between a mother and her doctor; `content_reports.reviewed_by_admin` |
| `0033_symptom_days` | `symptom_days` — each symptom on each day, for the day-by-day history |
| `0034_rls_everywhere` | row level security on every table, an index behind every foreign key |
| `0035_call_sharing` | `video_call_messages`, `video_call_transcript`, and `video_calls.notes_shared` (false for calls made before it, whose notes were promised private) |
| `0036_call_pictures` | pictures added in a call: `documents.call_id`, `documents.kept` and the kind `note` (stays with the call, not on her record), and `document_bytes`, a copy of those pictures for hosts whose disk is not kept (since `0050`, of every document) |
| `0037_care_alerts` | `care_alerts` — one row per urgent finding per day, so nobody is told twice; the stage `loss` in `users.stage` |
| `0038_ai_plans` | `subscriptions`, `ai_settings`, `ai_usage`, `ai_suggestions`, `ai_reviews` |
| `0039_companion` | `companion_messages`, and the companion's own consent |
| `0040_visit_discount` | `appointments.discount_bdt` — what Care Plus took off a paid visit; `fee_bdt` is what she pays |
| `0041_guardian_pairing_code` | `emergency_contacts.pair_code` and `pair_code_until` — the eight digits a guardian's phone pairs with |
| `0042_doctor_due_date` | `pregnancies.own_lmp`, `edd_set_by` and `edd_set_at` — the delivery date her doctor sets, with her own kept beside it |
| `0046_doctor_verification` | `doctor_degrees` (one row per degree, with its status), `doctor_proofs` (pictures sent for the check), `doctor_checks` (who checked what), and the licence's country, key and end date on `doctors` |
| `0047_doctor_fees` | what a clinician charges for a video visit and for messaging, and how long each lasts; `appointments.visit_minutes` |
| `0048_prescription_reading` | `prescription_readings` (what she confirmed from a prescription), and its own consent in `ai_settings` |
| `0049_reply_reminders` | when a doctor was last reminded of a conversation nobody answered |
| `0050_pictures_in_database` | `picture_bytes` — profile photos, chat photos and community pictures; prescriptions and reports use `document_bytes` |
| `0051_angry_mood` | "Angry" joins the moods she can log |
| `0052_app_notifications` | `app_devices` (phones the server can reach through Firebase) and `reminder_done` (what she marked as taken or done) |
| `0053_report_reading` | `report_readings` (what was read from her test reports, and what she confirmed), `documents.report_reading_id`, and its own consent in `ai_settings` |
| `0054_news_stories` | the day's health news, one row for each of the 25 groups and language; replaced every morning; and `news_pictures`, the stories' small pictures |
| `0055_call_analyses` | `video_calls.analysed_at` — which calls were turned into a summary, counted against the mother's plan |
| `0056_stage_changes` | one account through every stage: `stage_changes` (each change, and what stood before it), `stage_asks` (when she is next asked), `past_pregnancies`, how and when a pregnancy ended on `pregnancies`, and `children.lost_at` |

> **`0014` is worth reading if you read only one.** `vaccinations` originally
> had no owner column, which meant it was one global list that every account
> read from and wrote to. Marking a dose given for one child marked it for
> every child in the system. The migration adds `user_id` and `child_id`, and
> the model now throws if it is ever called without a scope.

---

## Files in this folder

| File | What it is |
|---|---|
| `migrations/` | The numbered files. **The source of truth.** |
| `schema.sql` | A consolidated snapshot of the *current* shape, for reading. Not applied by any script. |
| `seed.sql` | Demo data, with every date written relative to today |
| `reset.js` | Applies every migration in order (`npm run db:reset`) |
| `seed.js` | Loads `seed.sql` (`npm run db:seed`) |
| `seed-stages.js` | Adds the three life-stage demo mothers (`npm run db:stages`) |
| `seed-passwords.js` | Hashes a password onto every account (`npm run db:passwords`) |
| `seed-demo-patient.js` | One richly-populated patient for demos |
| `test-models.js` | 212 assertions against the real database (`npm run db:test`) |
| `test-care-alerts.js` | who is told what, and who is not (`npm run alerts:test`). Writes to the database: use a test one |
| `test-stage-changes.js` | moving from stage to stage: what is kept, what is refused, when she is asked, and taking it back (`npm run stages:test`). Writes to the database: use a test one |
| `test-care-plan.js`, `test-clinical-rules.js`, `test-dashboard.js` | the health rules and what each screen says. No database needed (`npm run test:rules`) |
| `fixtures-clinical-sentences.js` | sentences mothers might write, and what each must lead to |
| `audit-api.js` | End-to-end HTTP audit with a cookie jar (`npm run api:audit`) |
| `check.js` / `latency.js` / `bench.js` | Connection, round-trip and query timing |

`reset.js` runs **each migration inside its own transaction**, so a failure
leaves nothing half-applied.

---

## Design rules that recur

These conventions show up in almost every table, so they are worth stating
once rather than repeating per-table.

**1. Every foreign key states what happens on delete.**
There is no default. `CASCADE` means the row is meaningless without its
parent — her vitals cannot outlive her account. `SET NULL` means the row still
means something — a community post whose author closed their account is still
part of the conversation, so `posts.user_id` goes null and the stored
`author` name carries it.

**2. Fixed vocabularies are `CHECK` constraints, not application rules.**
`appointments.status` can only ever be one of five words. Enforcing that in
JavaScript means it holds only for code paths that remember to check; enforcing
it in the column means it holds for the seed script, a migration, and a
late-night `psql` session too.

**3. Clinical ranges are constraints as well.**
`vitals.fetal_bpm` must be 60–240; `heart_bpm` 30–220; `child_logs.temp_c`
30–45. These are not validation niceties. A transposed digit in a heart rate is
the kind of thing that should fail loudly at the database rather than be
charted as if it were real.

**4. "One per day" is a unique constraint.**
`daily_logs (user_id, date)` and `child_logs (child_id, date)` are unique, so
the day's entry is edited rather than duplicated. The models use
`INSERT … ON CONFLICT … DO UPDATE` and only overwrite the fields supplied,
which is what lets her fill in her mood in the morning and her sleep at night.

**5. Partial unique indexes express "unique when it applies".**

```sql
-- a mother may end care with a doctor many times over, but only one
-- ending can be the current one
CREATE UNIQUE INDEX care_terminations_active_key
    ON care_terminations (user_id, doctor_id) WHERE resumed_at IS NULL;

-- emails are unique case-insensitively, and only when present; a licence is
-- unique per country however it was typed (license_key)
CREATE UNIQUE INDEX doctors_email_key   ON doctors (lower(email))       WHERE email       IS NOT NULL;
CREATE UNIQUE INDEX doctors_license_once ON doctors (license_key)      WHERE license_key IS NOT NULL;
CREATE UNIQUE INDEX users_email_key     ON users   (lower(email))       WHERE email       IS NOT NULL;

-- one report per person per item, so reporting is not a voting mechanism
CREATE UNIQUE INDEX content_reports_post_reporter_key
    ON content_reports (post_id, reporter_id)
    WHERE post_id IS NOT NULL AND reporter_id IS NOT NULL;
```

**6. Indexes follow the queries the app actually makes.**
`vitals (user_id, date DESC)` because every read is "her recent readings".
`messages (user_id, doctor_id, sent_at)` because every read is one thread.
`content_reports (state, created_at) WHERE state = 'open'` because the
moderation queue only ever looks at open reports.

---

## The schema

### Overview

Six clusters, all hanging off `users`.

```mermaid
flowchart TB
    subgraph ID["Identity &amp; access"]
        users["users"]
        sessions["sessions"]
        doctors["doctors"]
    end
    subgraph MAT["Maternal tracking"]
        pregnancies["pregnancies"]
        vitals["vitals"]
        daily_logs["daily_logs"]
        symptoms["symptoms"]
        reminders["reminders"]
    end
    subgraph CH["The child"]
        children["children"]
        growth_records["growth_records"]
        milestones["milestones"]
        child_logs["child_logs"]
        vaccinations["vaccinations"]
    end
    subgraph CARE["The care relationship"]
        appointments["appointments"]
        appointment_changes["appointment_changes"]
        care_terminations["care_terminations"]
        messages["messages"]
        documents["documents"]
    end
    subgraph COM["Community"]
        posts["posts"]
        post_comments["post_comments"]
        content_reports["content_reports"]
        articles["articles"]
    end
    subgraph SOS["Emergency"]
        sos_alerts["sos_alerts"]
        sos_notifications["sos_notifications"]
        emergency_contacts["emergency_contacts"]
    end

    users --> MAT
    users --> CH
    users --> CARE
    users --> COM
    users --> SOS
    doctors --> CARE
```

### Identity and access

One `users` table holds mothers, clinicians and admins, separated by `role`.
A clinician has both a `users` row (how they sign in) and a `doctors` row (how
they appear in the directory), linked by `doctors.user_id`.

`sessions.id` is the **SHA-256 of** the session token (`0021`), not the token:
the random value lives only in the browser's httpOnly cookie, and a copy of
this table unlocks nothing. Signing out deletes the row, so a copied cookie
dies with it; so does `last_seen_at` falling more than a week behind (twelve
hours for a clinician), which is refused at lookup and swept daily.

```mermaid
erDiagram
    users ||--o{ sessions : "signs in, many devices"
    users |o--o| doctors : "clinician account"

    users {
        int  id PK
        text name
        text role "mother | clinician | admin"
        text email UK "unique, case-insensitive"
        text stage "planning|pregnant|new-mother|parent|general"
        text password_hash "scrypt"
        text language "en | bn"
        text emergency_number
        text terms_version "what she agreed to at registration (0022)"
        timestamptz terms_accepted_at
        date dob
        real height_cm "hers; the pregnancy row keeps the pre-pregnancy copy"
        real weight_kg
        text allergies
        jsonb intake "stage-specific questionnaire answers by question id (0024)"
    }
    users ||--o{ push_subscriptions : "devices to notify"
    push_subscriptions {
        int  id PK
        int  user_id FK
        text endpoint UK "the browser's push service URL"
        text p256dh "the device's key; messages are encrypted to it"
        text auth
        timestamptz last_used_at
    }
    sessions {
        text id PK "sha256(token), hex"
        int  user_id FK
        timestamptz expires_at
        timestamptz last_seen_at "idle limit runs from here"
        text user_agent "shown as 'Chrome on Android'"
    }
    doctors {
        int  id PK
        int  user_id FK "null for seeded doctors"
        text name
        text specialty
        text qualification
        int  years
        text license_no UK
        text email UK
        real rating
        bool available
        int  capacity
    }
```

`users.stage` is what drives the whole client. A woman planning a pregnancy, a
woman 29 weeks pregnant, a new mother and the parent of a two-year-old get
different dashboards, different daily questions and different guidance — all
keyed off this one column.

### Maternal tracking

```mermaid
erDiagram
    users ||--o{ pregnancies : "has"
    users ||--o{ vitals : "logs"
    users ||--o{ daily_logs : "one per day"
    users ||--o{ symptoms : "reports"
    users ||--o{ reminders : "is due"

    pregnancies {
        int  id PK
        int  user_id FK
        date lmp "last menstrual period"
        real height_cm
        real pre_weight_kg
    }
    vitals {
        int  id PK
        int  user_id FK
        date date
        int  systolic
        int  diastolic
        int  sugar
        real weight_kg
        real temp_c
        int  fetal_bpm "60-240"
        int  heart_bpm "30-220"
    }
    daily_logs {
        int  id PK
        int  user_id FK
        date date UK "unique with user_id"
        text mood
        int  kicks
        real water_litres
        real sleep_hours
    }
    symptoms {
        int  id PK
        int  user_id FK
        text name
        text intensity "mild|mid|high|severe"
        int  days_present
        bool from_voice
    }
```

**Only the LMP is stored.** Week number, trimester, due date and days remaining
are *derived* from `pregnancies.lmp` on every read. Storing a week number would
mean a row that is quietly wrong tomorrow; deriving it means it cannot be.

### The child

```mermaid
erDiagram
    users    ||--o{ children : "parent of"
    children ||--o{ growth_records : "measured"
    children ||--o{ milestones : "reaches"
    children ||--o{ child_logs : "one per day"
    children ||--o{ vaccinations : "doses for"
    users    ||--o{ vaccinations : "doses for"

    children {
        int  id PK
        int  user_id FK
        text name
        date dob
        text gender
    }
    growth_records {
        int  id PK
        int  child_id FK
        date date
        real age_months
        real weight_kg
        real height_cm
        real head_cm
    }
    child_logs {
        int  id PK
        int  child_id FK
        date date UK "unique with child_id"
        int  feeds "0-30"
        int  wet_nappies "0-30"
        real sleep_hours "0-24"
        real temp_c "30-45"
        text mood
    }
    vaccinations {
        int  id PK
        int  user_id FK
        int  child_id FK "null for a mother's own dose"
        text subject "child | mother"
        text name
        date due_date
        text status "done | due | upcoming"
    }
```

`growth_records` stores only the raw measurement. Percentiles are computed at
read time against the **WHO Child Growth Standards** LMS parameters (in
`models/data/whoGrowth.js`), using the curve for that child's sex — which is
why `children.gender` matters clinically and is not decoration.

`vaccinations` serves both mother and child, hence `subject` plus two nullable
owner columns.

### The care relationship

```mermaid
erDiagram
    users        ||--o{ appointments : "books"
    doctors      ||--o{ appointments : "accepts"
    appointments ||--o{ appointment_changes : "rescheduled"
    users        ||--o{ care_terminations : "ends care"
    doctors      ||--o{ care_terminations : "ends care"
    users        ||--o{ messages : "sends"
    doctors      ||--o{ messages : "replies"
    users        ||--o{ documents : "uploads"

    appointments {
        int  id PK
        int  user_id FK
        int  doctor_id FK
        date date
        text status "requested|accepted|declined|cancelled|completed"
        int  fee_bdt
        text payment_method "bkash | nagad | card"
        text plan "visit | visit-plus-chat"
        date chat_until
        text cancelled_by "mother | doctor"
        text cancel_reason
    }
    appointment_changes {
        int  id PK
        int  appointment_id FK
        text moved_by "mother | doctor"
        date from_date
        date to_date
        text reason
    }
    care_terminations {
        int  id PK
        int  user_id FK
        int  doctor_id FK
        text ended_by "mother | doctor"
        text reason
        text note "free text"
        timestamptz resumed_at "null while ended"
    }
    documents {
        int  id PK
        int  user_id FK
        int  vaccination_id FK
        int  report_reading_id FK
        text kind "prescription | report"
        text file_name
        text mime
        date taken_on
    }
```

Rescheduling and termination are **kept as history, not as edits**. A moved
appointment writes an `appointment_changes` row rather than overwriting the
date, and ending care writes a `care_terminations` row with the reason and the
free-text note, rather than deleting the pairing. Booking again sets
`resumed_at` — the ending stays on the record.

### Community and moderation

```mermaid
erDiagram
    users         ||--o{ posts : "writes"
    posts         ||--o{ post_comments : "has"
    users         ||--o{ post_comments : "writes"
    posts         ||--o{ content_reports : "reported"
    post_comments ||--o{ content_reports : "reported"
    users         ||--o{ content_reports : "reports"
    users         ||--o{ content_reports : "an admin reviews"

    posts {
        int  id PK
        int  user_id FK "SET NULL if account closes"
        text author "kept, so the thread survives"
        text role "mother | doctor"
        text title
        text image_file
        timestamptz hidden_at
    }
    content_reports {
        int  id PK
        int  post_id FK "exactly one of post_id"
        int  comment_id FK "or comment_id"
        int  reporter_id FK
        text reason "medical-misinformation|harassment|privacy|spam|explicit|other"
        text state "open | upheld | dismissed"
        int  reviewed_by_admin FK
        text review_note
    }
```

A report points at **either** a post or a comment, never both and never
neither. That is a single constraint rather than application logic:

```sql
CHECK ((post_id IS NULL) <> (comment_id IS NULL))
```

`medical-misinformation` exists as its own reason because on a maternal health
board it is the category that matters most and sorts as urgent.

### Emergency

```mermaid
erDiagram
    users      ||--o{ sos_alerts : "triggers"
    sos_alerts ||--o{ sos_notifications : "fans out to"
    users      ||--o{ emergency_contacts : "nominates"

    sos_alerts {
        int  id PK
        int  user_id FK
        timestamptz triggered_at
        float8 lat
        float8 lng
        real accuracy
        text location_note "denied|unavailable|timeout"
        text status "active | safe | cancelled"
    }
    sos_notifications {
        int  id PK
        int  alert_id FK
        text recipient
        text channel "in-app | guardian-app | sms"
        text state "alerted | pending | acknowledged"
    }
    emergency_contacts {
        int  id PK
        int  user_id FK
        text name
        text relation
        text phone
        bool app_linked
        text access_token UK "for the Guardian app"
    }
```

`location_note` records **why** there is no location — permission denied, GPS
unavailable, or timed out. An SOS with no coordinates and no explanation is
indistinguishable from one that was never sent.

`sos_notifications` is a row per recipient per channel, so the alert can
honestly report "2 alerted, 3 queued" instead of claiming everyone was reached.

---

## Building it from scratch

```bash
npm run db:reset       # apply every migration, in order
npm run db:seed        # demo data, dates relative to today
npm run db:stages      # the three extra life-stage mothers
npm run db:passwords   # hash a password onto every account
```

> `db:reset` is destructive — `0001` opens with `DROP TABLE … CASCADE`.
> Once there is data worth keeping, add a new numbered migration instead.

**`db:passwords` must be re-run after `db:stages`**, since new accounts arrive
without a hash and cannot sign in until they have one.

Then verify:

```bash
npm run db:check       # connection + round-trip latency
npm run db:test        # 212 assertions against the real database
npm run api:audit      # end-to-end HTTP audit with a signed-in cookie jar
```

---

## Known gaps

Recorded here rather than left to be discovered.

**`doctors.hospital` is still in the live database.** `0008` drops it, but that
migration never ran there. A fresh database does not have the column, and
nothing reads it.

**RLS has no policies, on purpose.** `0034` turned row level security on for
every table (`0002` had missed those made later, `sessions` among them). With
no policy, the public `anon` and `authenticated` keys can read nothing; the
server connects as the tables' owner, which RLS does not apply to. Supabase
lists this as "RLS enabled, no policy" at *info* level. A new table needs
`ENABLE ROW LEVEL SECURITY` in its own migration.

**The demo accounts all share a known password.** They are listed in the
project README and set by `seed-passwords.js`. A known password on a medical
record is the whole problem — every demo account must be removed before this
database holds anything real.
