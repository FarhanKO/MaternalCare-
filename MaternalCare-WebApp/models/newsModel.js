/**
 * Health news, once a day.
 *
 * Mothers are in 25 groups: five for each stage, chosen from their own records
 * (groupsOf). Each morning the stories of every group are fetched and take the
 * place of yesterday's in `news_stories`; everybody in a group is then given
 * the same ones. However many mothers there are, the services are asked the
 * same few times a day.
 *
 * They receive only a subject and a language, never who asked. Symptoms,
 * readings, age, pregnancy week and blood group are in no request.
 */
const { createHash } = require('node:crypto');

const db = require('../config/db');
const outsidePicture = require('../config/outsidePicture');
const clinical = require('../clinical/index.mjs');
const childModel = require('./childModel');
const dailyLogModel = require('./dailyLogModel');
const intakeModel = require('./intakeModel');
const symptomModel = require('./symptomModel');
const vitalModel = require('./vitalModel');

/** Stories one mother sees in a day. */
const SHOWN = 5;
/** Kept for each group: a few to spare, for a mother in two groups that share a story. */
const KEPT = 8;
/** The news day begins at six in the morning in Dhaka, which is midnight UTC. */
const newsDay = (at = new Date()) => at.toISOString().slice(0, 10);
/** When nothing new can be had, old stories are shown this many days, then deleted. */
const STALE_DAYS = 3;
/** A group is not asked for again sooner than this, whatever happened. */
const RETRY = '15 minutes';
/** NewsData.io's free plan takes 30 requests in 15 minutes, and a group needs one or two. */
const BETWEEN_MS = 70 * 1000;
const EVERY_MS = 10 * 60 * 1000;
/** Where the app gets a story's picture (routes/api). */
const PICTURES = '/api/community/news/pictures/';
const TIMEOUT_MS = 8000;

/*
 * The most pressing first; `general` is for a mother whose records point
 * nowhere, and fills up a group with too few stories. At most 100 characters:
 * the free plan refuses more. Two words that belong together need quotes, or
 * each is looked for on its own.
 */
const GROUPS = {
  planning: {
    pressure: { en: '"high blood pressure" OR hypertension', bn: '"উচ্চ রক্তচাপ" OR রক্তচাপ' },
    sugar: { en: 'diabetes OR obesity OR "healthy weight"', bn: 'ডায়াবেটিস OR স্থূলতা OR "বাড়তি ওজন"' },
    food: { en: '"folic acid" OR anaemia OR anemia OR "healthy diet"', bn: '"ফলিক অ্যাসিড" OR রক্তস্বল্পতা OR পুষ্টি' },
    mind: { en: '"mental health" OR stress OR insomnia', bn: '"মানসিক স্বাস্থ্য" OR "মানসিক চাপ" OR অনিদ্রা' },
    general: { en: 'preconception OR fertility OR "planning pregnancy" OR "reproductive health"', bn: 'গর্ভধারণ OR "প্রজনন স্বাস্থ্য" OR বন্ধ্যাত্ব' },
  },
  pregnant: {
    pressure: { en: 'preeclampsia OR (pregnancy AND ("blood pressure" OR hypertension))', bn: 'প্রি-এক্লাম্পসিয়া OR (গর্ভবতী AND রক্তচাপ)' },
    sugar: { en: '"gestational diabetes" OR (pregnancy AND (diabetes OR "blood sugar"))', bn: '(গর্ভাবস্থা OR গর্ভবতী) AND ডায়াবেটিস' },
    food: { en: '(pregnancy OR pregnant) AND (iron OR anaemia OR nutrition OR diet)', bn: '(গর্ভাবস্থা OR গর্ভবতী) AND (পুষ্টি OR রক্তস্বল্পতা OR খাবার)' },
    mind: { en: '(pregnancy OR pregnant) AND (sleep OR stress OR "mental health")', bn: '(গর্ভাবস্থা OR গর্ভবতী) AND (মানসিক OR ঘুম)' },
    general: { en: 'pregnancy OR "maternal health" OR "antenatal care" OR childbirth', bn: 'গর্ভাবস্থা OR মাতৃস্বাস্থ্য OR গর্ভবতী OR প্রসূতি' },
  },
  'new-mother': {
    recovery: { en: 'postpartum OR postnatal OR "after childbirth" OR "caesarean recovery"', bn: '"প্রসব-পরবর্তী" OR "প্রসবের পর" OR প্রসূতি' },
    newborn: { en: 'newborn OR (baby AND (vaccine OR vaccination))', bn: 'নবজাতক OR (শিশু AND টিকা)' },
    feeding: { en: 'breastfeeding OR "breast milk" OR lactation', bn: '"বুকের দুধ" OR "মাতৃদুগ্ধ" OR "মায়ের দুধ"' },
    mind: { en: '"postpartum depression" OR "postnatal depression" OR "maternal mental health"', bn: '"প্রসব-পরবর্তী বিষণ্নতা" OR "মানসিক স্বাস্থ্য"' },
    general: { en: '"maternal health" OR "mother and baby" OR "newborn care"', bn: 'মাতৃস্বাস্থ্য OR "মা ও শিশু" OR নবজাতক' },
  },
  parent: {
    illness: { en: 'child AND (fever OR diarrhoea OR pneumonia OR dengue)', bn: 'শিশু AND (জ্বর OR ডায়রিয়া OR নিউমোনিয়া OR ডেঙ্গু)' },
    vaccine: { en: '"child vaccination" OR immunisation OR immunization', bn: '"শিশুর টিকা" OR টিকাদান' },
    growth: { en: '"child nutrition" OR "child development" OR malnutrition', bn: '"শিশুর পুষ্টি" OR "শিশুর বিকাশ" OR অপুষ্টি' },
    herself: { en: '"women\'s health" OR ("blood pressure" AND women)', bn: '"নারী স্বাস্থ্য" OR "নারীর স্বাস্থ্য"' },
    general: { en: '"child health" OR "maternal and child health" OR paediatric', bn: '"শিশু স্বাস্থ্য" OR "মা ও শিশু" OR "শিশুর যত্ন"' },
  },
  // after a loss, nothing about babies (ABOUT_BABIES)
  loss: {
    mind: { en: '"mental health" OR "grief support" OR counselling', bn: '"মানসিক স্বাস্থ্য" OR কাউন্সেলিং' },
    sleep: { en: '"better sleep" OR insomnia OR "sleep health"', bn: '"ঘুমের সমস্যা" OR অনিদ্রা OR "ভালো ঘুম"' },
    food: { en: 'nutrition OR "healthy diet" OR anaemia', bn: 'পুষ্টি OR "স্বাস্থ্যকর খাবার" OR রক্তস্বল্পতা' },
    move: { en: '"regular exercise" OR walking OR yoga', bn: 'ব্যায়াম OR হাঁটা OR যোগব্যায়াম' },
    general: { en: '"women\'s health" OR wellbeing OR "healthy lifestyle"', bn: '"নারী স্বাস্থ্য" OR "সুস্থ থাকার" OR "স্বাস্থ্যকর জীবন"' },
  },
};
const ALL = Object.entries(GROUPS).flatMap(([stage, groups]) => Object.entries(groups).map(([name, q]) => ({ key: `${stage}:${name}`, stage, q })));

/** Which group answers each thing her records can show, at each stage. */
const LEADS_TO = {
  planning: { pressure: 'pressure', sugar: 'sugar', iron: 'food', food: 'food', mind: 'mind', sleep: 'mind' },
  pregnant: { pressure: 'pressure', sugar: 'sugar', iron: 'food', food: 'food', mind: 'mind', sleep: 'mind' },
  'new-mother': { pressure: 'recovery', sugar: 'recovery', iron: 'recovery', vaccine: 'newborn', illness: 'newborn', food: 'feeding', mind: 'mind', sleep: 'mind' },
  parent: { illness: 'illness', vaccine: 'vaccine', growth: 'growth', pressure: 'herself', sugar: 'herself', iron: 'herself', food: 'herself', mind: 'herself', sleep: 'herself' },
  loss: { mind: 'mind', sleep: 'sleep', iron: 'food', food: 'food', pressure: 'move', sugar: 'move' },
};

const HARD_MOODS = new Set(['Sad', 'Anxiety', 'Stress', 'Angry']);
/** What her record can point to, the most pressing first, and the conditions and symptoms that do. */
const SUBJECTS = {
  pressure: { conditions: ['preeclampsia', 'eclampsia', 'htn'], symptoms: /severe headache|blurred vision|swelling/i },
  sugar: { conditions: ['gdm'] },
  iron: { conditions: ['anaemia', 'severe_anaemia', 'thalassaemia'], symptoms: /fatigue|tired|dizz/i },
  mind: { conditions: ['depression', 'severe_mental'], symptoms: /low mood|anxi/i },
  vaccine: {},
  sleep: { symptoms: /poor sleep|insomnia/i },
  breathing: { conditions: ['asthma', 'lung'] },
  food: {},
};
/** Days a reading, a log or a symptom still says something about now. */
const RECENT_DAYS = 30;

/**
 * What this mother's records show: her conditions, her newest reading of each
 * kind, her last week of sleep, water and mood, her symptoms, her answers, and
 * her child's symptoms and late vaccines.
 */
async function signsOf(user) {
  const stage = user.stage || 'pregnant';
  const since = Date.now() - RECENT_DAYS * 86_400_000;
  const withChild = childModel.shownFor({ stage });
  const [row, logs, symptoms, readings, child, lateVaccine] = await Promise.all([
    db.one('SELECT conditions, intake FROM users WHERE id = $1', [user.id]),
    dailyLogModel.history(user.id, 7),
    symptomModel.all(user.id),
    vitalModel.history(user.id, 20),
    withChild ? childModel.forUser(user.id) : null,
    withChild ? db.one("SELECT 1 FROM vaccinations WHERE user_id = $1 AND subject = 'child' AND status <> 'done' AND due_date::date < CURRENT_DATE LIMIT 1", [user.id]) : null,
  ]);
  const found = new Set();

  const conditions = clinical.conditionsIn(row?.conditions, { pregnant: stage === 'pregnant', stage }).filter((c) => !c.past);
  for (const [subject, by] of Object.entries(SUBJECTS)) {
    if (conditions.some((c) => by.conditions?.includes(c.id))
      || symptoms.some((s) => s.confirmedToday && by.symptoms?.test(s.name))) found.add(subject);
  }

  const recent = readings.filter((r) => Date.parse(r.date) >= since);
  const newest = (col) => recent.filter((r) => r[col] != null).at(-1);
  const pressure = newest('systolic');
  if (pressure && vitalModel.outside(pressure, stage).includes('systolic')) found.add('pressure');
  const sugar = newest('sugar');
  if (sugar && vitalModel.outside(sugar, stage).includes('sugar')) found.add('sugar');

  const week = logs.filter((l) => Date.parse(l.date) >= Date.now() - 8 * 86_400_000);
  const average = (key) => {
    const said = week.map((l) => l[key]).filter((v) => v != null).map(Number);
    return said.length >= 2 ? said.reduce((a, b) => a + b, 0) / said.length : null;
  };
  const sleep = average('sleepHours');
  if (sleep !== null && sleep < 6) found.add('sleep');
  const water = average('waterLitres');
  if (water !== null && water < 1.5) found.add('food');
  const history = intakeModel.historyFor(row);
  if (week.filter((l) => HARD_MOODS.has(l.mood)).length >= 2
    || (['new-mother', 'loss'].includes(stage) && history.mood === 'often')) found.add('mind');
  if ((stage === 'new-mother' && ['no', 'unsure'].includes(history.babyVaccinated))
    || (stage === 'parent' && ['no', 'unsure'].includes(history.childVaccinated))) found.add('vaccine');
  if (stage === 'parent' && ['some', 'unsure'].includes(history.growthConcern)) found.add('growth');
  if (lateVaccine) found.add('vaccine');
  if (child && (await symptomModel.forChild(child.id)).some((s) => s.confirmedToday)) found.add('illness');

  return found;
}

/** At most two SUBJECTS, for the reading list. A child's growth is a matter of food there. */
async function interestsOf(user) {
  const found = await signsOf(user);
  if (found.has('growth')) found.add('food');
  return Object.keys(SUBJECTS).filter((subject) => found.has(subject)).slice(0, 2);
}

/** Her one or two groups, the most pressing first; `general` when nothing stands out. */
async function groupsOf(user) {
  const stage = Object.hasOwn(GROUPS, user.stage) ? user.stage : 'pregnant';
  const wanted = new Set([...await signsOf({ ...user, stage })].map((sign) => LEADS_TO[stage][sign]));
  const hers = Object.keys(GROUPS[stage]).filter((name) => wanted.has(name)).slice(0, 2);
  return hers.length ? hers : ['general'];
}

/** After a loss, no story about a pregnancy, a birth or a baby, whatever it was found under. */
const ABOUT_BABIES = /pregnan|bab(y|ies)|birth|newborn|infant|matern|miscarr|fetal|foetal|breastfe|eclampsia|গর্ভ|শিশু|নবজাত|প্রসব|প্রসূত|মাতৃ|মায়ের দুধ|বুকের দুধ|child|toddler|mother|mum|parenting|সন্তান|বাচ্চা|অন্তঃসত্ত্বা|জন্মদান|মায়ে/i;

function normalizedArticle({ title, description, url, source, publishedAt, image, provider }) {
  if (typeof title !== 'string' || typeof url !== 'string' || !source) return null;
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.protocol !== 'https:' || !parsed.hostname) return null;
  const published = new Date(publishedAt);
  if (!Number.isFinite(published.getTime())) return null;
  return {
    id: createHash('sha256').update(parsed.href).digest('hex').slice(0, 24),
    title: title.trim().slice(0, 220),
    summary: typeof description === 'string' ? description.trim().slice(0, 500) : '',
    url: parsed.href,
    source: String(source).slice(0, 100),
    publishedAt: published.toISOString(),
    image: typeof image === 'string' && image.startsWith('https://') ? image : null,
    provider,
  };
}

async function getJson(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`News provider returned ${response.status}`);
  return response.json();
}

/** Stories we cannot read are not "no news": a service that renames its fields must not go unnoticed. */
function understood(list, read) {
  if (!Array.isArray(list)) throw new Error('News provider sent no list');
  const articles = list.map(read).filter(Boolean);
  if (list.length && !articles.length) throw new Error(`News provider sent ${list.length} stories in a form we do not know`);
  return articles;
}

/** `q`: what to look for. `country`: 'bd', or null for anywhere. */
async function gnews(q, language, country) {
  const key = process.env.GNEWS_API_KEY;
  if (!key) return { provider: 'gnews', state: 'not_configured', articles: [] };
  const params = new URLSearchParams({
    category: 'health',
    ...(country && { country }),
    lang: language,
    max: '10',
    q,
  });
  const payload = await getJson(`https://gnews.io/api/v4/top-headlines?${params}`, { 'X-Api-Key': key });
  const articles = understood(payload.articles, (a) => normalizedArticle({
    title: a.title, description: a.description, url: a.url,
    source: a.source?.name, publishedAt: a.publishedAt, image: a.image, provider: 'gnews',
  }));
  return { provider: 'gnews', state: 'ok', articles };
}

async function newsData(q, language, country) {
  const key = process.env.NEWSDATA_API_KEY;
  if (!key) return { provider: 'newsdata', state: 'not_configured', articles: [] };
  const params = new URLSearchParams({
    category: 'health',
    ...(country && { country }),
    language,
    q,
    // no `timeframe`: it is for paid plans, and the free one refuses the request
    size: '10',
    remove_duplicate: '1',
  });
  const payload = await getJson(`https://newsdata.io/api/2/news?${params}`, { 'X-ACCESS-KEY': key });
  const articles = understood(payload.results, (a) => normalizedArticle({
    title: a.title, description: a.meta_description, url: a.url,
    source: a.source?.name, publishedAt: a.published_at, image: a.media?.image_url, provider: 'newsdata',
  }));
  return { provider: 'newsdata', state: 'ok', articles };
}

/** One service after the other: the second is asked only when the first has no answer. */
async function ask(q, language, country) {
  let state = 'not_configured';
  for (const service of [newsData, gnews]) {
    try {
      const got = await service(q, language, country);
      if (got.state === 'ok') return got;
    } catch (err) {
      state = 'unavailable';
      // the status only: an address or a header could carry the key
      console.warn(`  [news] ${service.name}: ${err.message}`);
    }
  }
  return { state, articles: [] };
}

/** A sick or worried mother is not shown a death, a lost pregnancy or a war in her morning news. Nor is anyone shown vaccines for cattle. */
const GRIM = /\b(die[sd]?|dying|dead|deaths?|deadly|fatal|kill(s|ed|ing)?|murder\w*|suicides?|rap(e|ed|ist)|crash\w*|corpse|bod(y|ies) found|miscarr\w*|stillb\w*|war|gaza|abused?)\b|মৃত্যু|মারা (যা|গে|গি)|মৃত|নিহত|প্রাণহানি|হত্যা|ধর্ষণ|লাশ|মরদেহ|দুর্ঘটনা|গর্ভপাত|মৃতপ্রসব|যুদ্ধ|গাজা|নির্যাতন|বাঁচাতে পার|বাঁচানো (গেল|যায়নি)|গবাদি|এফএমডি/i;

/** The words of a question, without its operators. */
const wordsOf = (q) => q.replace(/[()]/g, ' ').split(/"([^"]+)"|\s+/).filter((w) => w && !['OR', 'AND'].includes(w)).map((w) => w.toLowerCase());
/** How far a story is about the question: 2 by its headline, 1 by its first lines, 0 only somewhere in its text. */
function aboutness(article, q) {
  const says = (text) => wordsOf(q).some((w) => text.toLowerCase().includes(w));
  return says(article.title) ? 2 : says(article.summary) ? 1 : 0;
}

/** One event is in six papers at once. Half the words of the shorter headline in common, endings aside, is the same story. */
const stems = (title) => new Set((title.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => w.length > 2).map((w) => w.slice(0, 4)));
function sameStory(a, b) {
  const [x, y] = [stems(a.title), stems(b.title)];
  const least = Math.min(x.size, y.size);
  return a.url === b.url || (least > 2 && [...x].filter((w) => y.has(w)).length >= least / 2);
}
const withoutRepeats = (articles) => articles.reduce((kept, a) => (kept.some((k) => sameStory(k, a)) ? kept : [...kept, a]), []);

/** From Bangladesh, and from the whole world when that is too little. Null when nobody answered. */
async function fetchFor(group, language) {
  const fits = (a) => !GRIM.test(a.title) && (group.stage !== 'loss' || !ABOUT_BABIES.test(`${a.title} ${a.summary}`));
  const home = await ask(group.q[language], language, 'bd');
  if (home.state !== 'ok') return null;
  const about = (a) => aboutness(a, group.q[language]);
  const best = (articles) => articles.filter(fits).sort((a, b) => about(b) - about(a) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  let found = withoutRepeats(best(home.articles));
  if (found.filter(about).length < SHOWN) {
    const world = await ask(group.q[language], language, null);
    // hers from home first, then the world's; what only mentions the subject fills up what is left
    const all = [...found, ...best(world.articles)];
    found = withoutRepeats([...all.filter(about), ...all.filter((a) => !about(a))]);
  }
  return found;
}

const read = (key, language) => db.one(
  `SELECT stories, fetched_on::text AS fetched_on, checked_on::text AS checked_on FROM news_stories
    WHERE group_key = $1 AND language = $2`, [key, language],
);

const onTheWay = new Map();
/**
 * Today's stories of one group: from the table, or fetched now if today's have
 * not come yet. Yesterday's are replaced in the same step, so there is never a
 * moment with none, and never two days at once.
 */
function today(group, language) {
  const id = `${group.key}:${language}`;
  if (!onTheWay.has(id)) onTheWay.set(id, bring(group, language).finally(() => onTheWay.delete(id)));
  return onTheWay.get(id);
}
async function bring(group, language) {
  const day = newsDay();
  const had = await read(group.key, language);
  if (had?.checked_on === day || !configured()) return had;
  const mine = await db.run(
    `INSERT INTO news_stories (group_key, language) VALUES ($1, $2)
     ON CONFLICT (group_key, language) DO UPDATE SET tried_at = now()
      WHERE news_stories.tried_at < now() - $3::interval`,
    [group.key, language, RETRY],
  );
  if (!mine) return had;
  const found = await fetchFor(group, language);
  if (!found) return had;
  // yesterday's stories go; one still in the news stays only where new ones do not fill the day
  const seen = new Set((had?.stories ?? []).map((a) => a.url));
  const unseen = found.filter((a) => !seen.has(a.url)).slice(0, KEPT);
  const fresh = [...unseen, ...found.filter((a) => seen.has(a.url)).slice(0, Math.max(0, SHOWN - unseen.length))];
  // after a loss the drawn picture stays: nothing can look at a photo and say there is no baby in it
  const pictures = await Promise.all(fresh.map((a) => (group.stage === 'loss' ? null : outsidePicture.get(a.image))));
  const stories = fresh.map((a, i) => ({ ...a, image: pictures[i] ? `${PICTURES}${a.id}` : null }));
  await db.tx(async (t) => {
    for (const [i, bytes] of pictures.entries()) {
      if (bytes) await t.run('INSERT INTO news_pictures (story_id, bytes) VALUES ($1, $2) ON CONFLICT (story_id) DO UPDATE SET bytes = EXCLUDED.bytes', [fresh[i].id, bytes]);
    }
    await t.run(
      `UPDATE news_stories SET checked_on = $3::date,
              stories    = CASE WHEN $4::jsonb = '[]'::jsonb THEN stories ELSE $4::jsonb END,
              fetched_on = CASE WHEN $4::jsonb = '[]'::jsonb THEN fetched_on ELSE $3::date END
        WHERE group_key = $1 AND language = $2`,
      [group.key, language, day, JSON.stringify(stories)],
    );
    await dropPictures(t);
  });
  return read(group.key, language);
}

/** The pictures whose stories are gone. */
const dropPictures = (t) => t.run(`DELETE FROM news_pictures p WHERE NOT EXISTS (
  SELECT 1 FROM news_stories s, jsonb_array_elements(s.stories) a WHERE a->>'id' = p.story_id)`);

/** A story's small picture, or null. */
const picture = async (id) => (await db.one('SELECT bytes FROM news_pictures WHERE story_id = $1', [id]))?.bytes ?? null;

const configured = () => Boolean(process.env.NEWSDATA_API_KEY || process.env.GNEWS_API_KEY);

/** Today's five for one mother: from her group, or three and two from her two, each marked with it. */
async function forUser(user, stage, language = 'en') {
  const safeStage = Object.hasOwn(GROUPS, stage) ? stage : 'pregnant';
  const safeLanguage = language === 'bn' ? 'bn' : 'en';
  const hers = user?.role === 'mother' ? await groupsOf({ ...user, stage: safeStage }).catch((err) => {
    console.warn(`  [news] groups not read: ${err.message}`);
    return ['general'];
  }) : ['general'];

  const names = [...new Set([...hers, 'general'])];
  const rows = await Promise.all(names.map((name) => today({ key: `${safeStage}:${name}`, stage: safeStage, q: GROUPS[safeStage][name] }, safeLanguage)));
  const stories = names.map((name, i) => (rows[i]?.stories ?? []).map((a) => (name === 'general' ? a : { ...a, group: name })));

  const picked = new Map();
  const take = (from, most) => { for (const a of from) { if (picked.size >= SHOWN || most <= 0) return; if (![...picked.values()].some((p) => sameStory(p, a))) { picked.set(a.url, a); most -= 1; } } };
  if (hers.length === 2) { take(stories[0], 3); take(stories[1], 2); }
  for (const from of stories) take(from, SHOWN);

  const answered = picked.size > 0 || rows.some((row) => row?.checked_on === newsDay());
  return {
    articles: [...picked.values()],
    state: !configured() && !picked.size ? 'not_configured' : answered ? 'ok' : 'unavailable',
    day: rows[0]?.fetched_on ?? null,
  };
}

/** Every group in both languages, one after the other; what today already has is left alone. */
let running = false;
async function refresh({ between = BETWEEN_MS } = {}) {
  if (running) return 0;
  running = true;
  try {
    // too old to show, or of a group that is no more
    await db.run(`UPDATE news_stories SET stories = '[]', fetched_on = NULL WHERE fetched_on < $1::date - ${STALE_DAYS}`, [newsDay()]);
    await db.run('DELETE FROM news_stories WHERE group_key <> ALL($1::text[])', [ALL.map((g) => g.key)]);
    await dropPictures(db);
    if (!configured()) return 0;
    // the longest untried first, so that one refused question does not hold up the others
    const rows = await db.sql('SELECT group_key, language, checked_on::text AS checked_on, tried_at FROM news_stories');
    const known = new Map(rows.map((r) => [`${r.group_key}:${r.language}`, r]));
    const due = ['bn', 'en'].flatMap((language) => ALL.map((group) => ({ group, language, row: known.get(`${group.key}:${language}`) })))
      .filter((d) => d.row?.checked_on !== newsDay())
      .sort((a, b) => new Date(a.row?.tried_at ?? 0) - new Date(b.row?.tried_at ?? 0));
    let done = 0;
    for (const { group, language } of due) {
      const row = await today(group, language);
      // refused, or out of requests: the next pass carries on from here
      if (row?.checked_on !== newsDay()) break;
      done += 1;
      if (between) await new Promise((resolve) => { setTimeout(resolve, between).unref(); });
    }
    return done;
  } finally { running = false; }
}

/** By itself, every day: a pass at start and every ten minutes, which finds something to do once a day. */
function start() {
  const pass = () => refresh()
    .then((n) => { if (n) console.log(`  [news] today's stories came for ${n} group(s)`); })
    .catch((err) => console.error(`  [news] ${err.message}`));
  pass();
  const timer = setInterval(pass, EVERY_MS);
  timer.unref();
  return timer;
}

module.exports = { forUser, picture, groupsOf, interestsOf, refresh, start, newsDay, GROUPS, SUBJECTS, sameStory };
