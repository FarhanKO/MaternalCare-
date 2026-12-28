/**
 * Health news (models/newsModel): which group a mother is in, what the services
 * are told, and that each day's stories and pictures take the place of the
 * last. Nothing is fetched: the network is a stand-in.
 *
 *   npm run news:test        needs a database; adds one mother and removes her,
 *                            and empties news_stories, which fills again by itself
 */
const assert = require('node:assert/strict');
const db = require('../config/db');
const outsidePicture = require('../config/outsidePicture');
const news = require('../models/newsModel');

const real = globalThis.fetch;
let asked = [];
let reply = () => [];
globalThis.fetch = async (url, { headers }) => {
  const u = new URL(url);
  const q = u.searchParams.get('q');
  asked.push({ host: u.hostname, q, country: u.searchParams.get('country'), url: String(url), headers });
  const stories = reply(q, u.searchParams.get('country'));
  if (!stories) return new Response('{}', { status: 403 });
  return new Response(JSON.stringify(u.hostname === 'gnews.io'
    ? { articles: stories.map((s) => ({ ...s, source: { name: 'A paper' } })) }
    : {
      // as https://newsdata.io/documentation/news-api names them; about what was asked, unless it says otherwise
      results: stories.map((s) => (s.old ? { title: s.title, link: s.url, source_name: 'A paper', pubDate: s.publishedAt } : {
        title: s.title, meta_description: s.description || q, url: s.url, published_at: s.publishedAt,
        source: { name: 'A paper' }, media: { image_url: s.image_url ?? null },
      })),
    }));
};
console.warn = () => {};
const realGet = outsidePicture.get;
let pictures = () => null;
outsidePicture.get = async (address) => pictures(address);

let n = 0;
const story = (title) => { n += 1; return { title, description: '', url: `https://news.example/${n}`, publishedAt: new Date(Date.now() - n * 1000).toISOString() }; };
let passed = 0;
async function test(name, fn) {
  asked = []; pictures = () => null;
  await db.run('DELETE FROM news_stories');
  await fn();
  passed += 1;
  console.log(`  ok   ${name}`);
}

(async () => {
  process.env.NEWSDATA_API_KEY = 'nd-secret';
  delete process.env.GNEWS_API_KEY;
  // a mother of its own, gone at the end: nobody's record is touched
  const mother = await db.one("INSERT INTO users (name, role, email, stage) VALUES ('News test', 'mother', $1, 'pregnant') RETURNING id, role, stage", [`news-${Date.now()}@example.com`]);
  const clear = async () => {
    await db.run("UPDATE users SET conditions = '', intake = '{}'::jsonb WHERE id = $1", [mother.id]);
    for (const t of ['vitals', 'daily_logs', 'symptoms']) await db.run(`DELETE FROM ${t} WHERE user_id = $1`, [mother.id]);
  };

  // told apart by words of their own, or they would count as one story
  const own = () => { n += 1; return ['x', 'y', 'z'].map((c) => `${c}${n.toString(36).padStart(3, '0')}`).join(' '); };
  const many = (title, count = 6) => Array.from({ length: count }, () => story(`${title} ${own()}`));
  // the clock is not touched: the table is made a day older instead
  const nextDay = () => db.run("UPDATE news_stories SET fetched_on = fetched_on - 1, checked_on = checked_on - 1, tried_at = tried_at - interval '1 day'");
  const kept = async () => (await db.sql('SELECT stories FROM news_stories')).flatMap((r) => r.stories.map((a) => a.title));

  try {
    await test('25 groups, and every question fits the free plan in both languages', () => {
      const groups = Object.values(news.GROUPS).flatMap((g) => Object.values(g));
      assert.equal(groups.length, 25);
      for (const { en, bn } of groups) for (const q of [en, bn]) assert.ok(q && q.length <= 100, q);
    });

    await test('nothing on her record: her stage in general, and nothing about her is sent', async () => {
      assert.deepEqual(await news.groupsOf(mother), ['general']);
      reply = () => many('Antenatal care');
      const r = await news.forUser(mother, 'pregnant', 'en');
      assert.equal(r.articles.length, 5);
      assert.equal(r.state, 'ok');
      assert.deepEqual(asked.map((a) => a.country), ['bd']);
      assert.ok(!asked[0].url.includes('nd-secret'));
    });

    await test('a high reading puts her in the blood pressure group, a normal one takes her out', async () => {
      await db.run('INSERT INTO vitals (user_id, date, systolic, diastolic) VALUES ($1, CURRENT_DATE - 2, 152, 98)', [mother.id]);
      assert.deepEqual(await news.groupsOf(mother), ['pressure']);
      reply = (q) => many(q === news.GROUPS.pregnant.pressure.en ? 'Hypertension' : 'Clinic');
      const r = await news.forUser(mother, 'pregnant', 'en');
      assert.ok(r.articles.length === 5 && r.articles.every((a) => a.group === 'pressure'));
      assert.ok(asked.every((a) => !/152|98/.test(a.url)));
      await db.run('INSERT INTO vitals (user_id, date, systolic, diastolic) VALUES ($1, CURRENT_DATE - 1, 112, 72)', [mother.id]);
      assert.deepEqual(await news.groupsOf(mother), ['general']);
    });

    await test('two groups: three stories from the more pressing, two from the other', async () => {
      await db.run(`INSERT INTO daily_logs (user_id, date, sleep_hours, water_litres)
        SELECT $1, CURRENT_DATE - d, 5, 1 FROM generate_series(0, 2) d`, [mother.id]);
      assert.deepEqual(await news.groupsOf(mother), ['food', 'mind']);
      assert.deepEqual(await news.interestsOf(mother), ['sleep', 'food']);
      reply = () => many('A story');
      const r = await news.forUser(mother, 'pregnant', 'en');
      assert.deepEqual(r.articles.map((a) => a.group), ['food', 'food', 'food', 'mind', 'mind']);
      await clear();
    });

    await test('everyone in a group is one question, all day', async () => {
      reply = () => many('A story');
      await Promise.all([1, 2, 3].map(() => news.forUser(mother, 'pregnant', 'en')));
      await news.forUser(mother, 'pregnant', 'en');
      assert.equal(asked.length, 1);
    });

    await test('the daily pass fills every group once, and has nothing to do again that day', async () => {
      reply = () => many('Monday');
      assert.equal(await news.refresh({ between: 0 }), 50);
      assert.equal(asked.length, 50);
      assert.equal(await news.refresh({ between: 0 }), 0);
      assert.equal(asked.length, 50);
    });

    await test('the next day the old stories are gone and the new ones are there', async () => {
      reply = () => many('Monday');
      await news.refresh({ between: 0 });
      await nextDay();
      reply = () => many('Tuesday');
      assert.equal(await news.refresh({ between: 0 }), 50);
      assert.ok((await kept()).length >= 250 && (await kept()).every((t) => t.startsWith('Tuesday')));
      assert.equal((await db.one('SELECT count(*)::int AS n FROM news_stories')).n, 50);
    });

    await test('no answer the next day: she keeps the last ones, for three days at most', async () => {
      reply = () => many('Monday');
      await news.forUser(mother, 'pregnant', 'en');
      reply = () => null;
      await nextDay();
      await news.refresh({ between: 0 });
      assert.equal((await news.forUser(mother, 'pregnant', 'en')).articles.length, 5);
      for (let d = 0; d < 3; d += 1) await nextDay();
      await news.refresh({ between: 0 });
      assert.deepEqual(await kept(), []);
    });

    await test('one refused question does not hold up the others', async () => {
      const bad = news.GROUPS.planning.pressure.bn;
      reply = (q) => (q === bad ? null : many('A story'));
      await news.refresh({ between: 0 });
      await news.refresh({ between: 0 });
      assert.equal((await db.one('SELECT count(*)::int AS n FROM news_stories WHERE checked_on IS NOT NULL')).n, 49);
    });

    await test('no deaths in the headlines, and after a loss nothing about babies', async () => {
      reply = () => [story('Mother dies in hospital'), story('সড়ক দুর্ঘটনায় নিহত ২'), story('Newborn care ward opens'), story('গর্ভবতী নারীর যত্ন'), story('Talking about grief helps')];
      const lost = await news.forUser({ ...mother, stage: 'loss' }, 'loss', 'en');
      assert.ok(lost.articles.length && lost.articles.every((a) => a.title === 'Talking about grief helps'));
      const r = await news.forUser(mother, 'pregnant', 'en');
      assert.ok(r.articles.length && r.articles.every((a) => !/dies|নিহত/.test(a.title)));
    });

    await test('a picture is ours to serve, goes with its story, and is never shown after a loss', async () => {
      const withPicture = () => many('A story').map((s) => ({ ...s, image_url: `https://news.example/${s.url.split('/').pop()}.jpg` }));
      pictures = (address) => (address.endsWith('0.jpg') ? null : Buffer.from(address));
      reply = withPicture;
      const before = (await news.forUser(mother, 'pregnant', 'en')).articles;
      const shown = before.filter((a) => a.image);
      assert.ok(shown.length >= 4 && before.every((a) => a.image === null || a.image === `/api/community/news/pictures/${a.id}`));
      assert.ok((await news.picture(shown[0].id)).length > 0);
      // through the address the app uses, and without a login, as <img> asks
      const server = require('express')().use('/api', require('../routes/api')).listen(0);
      const answer = await real(`http://127.0.0.1:${server.address().port}${shown[0].image}`);
      server.close();
      assert.deepEqual([answer.status, answer.headers.get('content-type')], [200, 'image/webp']);
      await nextDay();
      reply = withPicture;
      const after = (await news.forUser(mother, 'pregnant', 'en')).articles;
      assert.equal(await news.picture(shown[0].id), null);
      assert.ok(await news.picture(after.find((a) => a.image).id));
      const lost = await news.forUser({ ...mother, stage: 'loss' }, 'loss', 'en');
      assert.ok(lost.articles.length && lost.articles.every((a) => a.image === null));
    });

    await test('only pictures, only from the open internet', async () => {
      for (const bad of ['http://a.org/x.jpg', 'https://127.0.0.1/x.jpg', 'https://2130706433/x.jpg', 'https://[::1]/x.jpg', 'https://a.org:8443/x.jpg', 'https://u:p@a.org/x.jpg', 'file:///etc/passwd', 'x']) assert.equal(outsidePicture.allowed(bad), null, bad);
      for (const bad of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.20.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1']) assert.equal(outsidePicture.isOpen(bad), false, bad);
      assert.equal(outsidePicture.isOpen('93.184.215.14'), true);
      // a name that leads to this machine
      assert.equal(await realGet('https://localhost/x.jpg'), null);
      const sharp = require('sharp');
      const make = (width, height) => sharp({ create: { width, height, channels: 3, background: '#c33' } }).jpeg().toBuffer();
      const small = await sharp(await outsidePicture.shrink(await make(1200, 800))).metadata();
      assert.deepEqual([small.format, small.width, small.height], ['webp', 258, 222]);
      assert.equal(await outsidePicture.shrink(await make(60, 60)), null);
      assert.equal(await outsidePicture.shrink(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"/>')), null);
      await assert.rejects(outsidePicture.shrink(Buffer.from('not a picture')));
    });

    await test('one event in many papers is one story, and what is about her subject comes first', async () => {
      const same = (a, b) => news.sameStory({ title: a, url: 'a' }, { title: b, url: 'b' });
      assert.ok(same('আগামী দুই বছরে স্বাস্থ্য খাতে দৃশ্যমান পরিবর্তন আসবে', 'দুই বছরের মধ্যে দেশের স্বাস্থ্যখাতে দৃশ্যমান পরিবর্তন আসবে : স্বাস্থ্যমন্ত্রী'));
      assert.ok(!same('শীতে সুস্থ থাকতে সহজ নিয়ম', 'শিশুর বুকে কফ জমলে করণীয়'));
      assert.ok(!same('মানসিক চাপের যেসব লক্ষণকে আমরা স্বাভাবিক মনে করি', 'পরীক্ষার চাপ ও শিশুর মানসিক স্বাস্থ্য'));
      reply = () => [story('Minister opens hospital wing'), story('New hospital wing opened by minister'), story('Budget talks go on today'), story('What antenatal care should include'), story('গাজায় নয় মাসে ৬৫০০ গর্ভপাত'), story('Safe exercise in pregnancy')];
      const r = await news.forUser(mother, 'pregnant', 'en');
      assert.deepEqual(r.articles.map((a) => a.title).slice(0, 2).sort(), ['Safe exercise in pregnancy', 'What antenatal care should include']);
      assert.equal(r.articles.length, 4);
    });

    await test('few stories at home, and the world is asked', async () => {
      reply = (q, country) => (country ? [] : many('World'));
      assert.equal((await news.forUser(mother, 'pregnant', 'en')).articles.length, 5);
      assert.deepEqual(asked.map((a) => a.country), ['bd', null]);
    });

    await test('stories in a form we do not know are a fault, not a day without news', async () => {
      reply = () => many('A story').map((s) => ({ ...s, old: true }));
      assert.equal((await news.forUser(mother, 'pregnant', 'en')).state, 'unavailable');
      assert.equal((await db.one('SELECT checked_on FROM news_stories')).checked_on, null);
    });

    await test('a refused key is said, not hidden, and so is a missing one', async () => {
      reply = () => null;
      assert.equal((await news.forUser(mother, 'pregnant', 'bn')).state, 'unavailable');
      delete process.env.NEWSDATA_API_KEY;
      assert.equal((await news.forUser(mother, 'pregnant', 'bn')).state, 'not_configured');
    });
  } finally {
    await db.run('DELETE FROM news_stories');
    await db.run('DELETE FROM news_pictures');
    await db.run('DELETE FROM users WHERE id = $1', [mother.id]);
    globalThis.fetch = real;
    await db.pool.end();
  }
  console.log(`\n  ${passed} passed\n`);
})().catch((err) => { console.error(err); process.exit(1); });
