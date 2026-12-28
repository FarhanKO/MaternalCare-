/**
 * Multi-provider health news aggregator.
 *
 * Providers receive only broad life-stage topics and display language. The
 * mother's symptoms, readings, age, pregnancy week and blood group are never
 * included in third-party requests; relevance ranking happens in her browser.
 */
const { createHash } = require('node:crypto');

// free plans allow 100 to 200 requests a day and are 12 hours behind: ten
// stage-and-language pairs, asked every three hours, stay within both
const CACHE_MS = 3 * 60 * 60 * 1000;
// a provider that failed is asked again sooner than one that answered
const RETRY_MS = 2 * 60 * 1000;
const TIMEOUT_MS = 8000;
const cache = new Map();

const TOPICS = {
  pregnant: {
    en: 'pregnancy OR maternal health OR antenatal care OR childbirth',
    bn: 'গর্ভাবস্থা OR মাতৃস্বাস্থ্য OR প্রসব OR গর্ভকালীন যত্ন',
  },
  planning: {
    en: 'preconception OR fertility OR pregnancy planning OR reproductive health',
    bn: 'গর্ভধারণের প্রস্তুতি OR প্রজনন স্বাস্থ্য OR মাতৃস্বাস্থ্য',
  },
  // after a loss, nothing about babies
  loss: {
    en: 'women health OR mental health OR grief support',
    bn: 'নারী স্বাস্থ্য OR মানসিক স্বাস্থ্য',
  },
  'new-mother': {
    en: 'postpartum OR newborn OR breastfeeding OR maternal health',
    bn: 'প্রসব-পরবর্তী OR নবজাতক OR বুকের দুধ OR মাতৃস্বাস্থ্য',
  },
  parent: {
    en: 'child health OR infant health OR vaccination OR newborn care',
    bn: 'শিশু স্বাস্থ্য OR শিশুর টিকা OR নবজাতকের যত্ন',
  },
};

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

async function gnews(stage, language) {
  const key = process.env.GNEWS_API_KEY;
  if (!key) return { provider: 'gnews', state: 'not_configured', articles: [] };
  const params = new URLSearchParams({
    category: 'health',
    country: 'bd',
    lang: language,
    max: '10',
    q: TOPICS[stage][language],
  });
  const payload = await getJson(`https://gnews.io/api/v4/top-headlines?${params}`, { 'X-Api-Key': key });
  const articles = (payload.articles ?? []).map((a) => normalizedArticle({
    title: a.title, description: a.description, url: a.url,
    source: a.source?.name, publishedAt: a.publishedAt, image: a.image, provider: 'gnews',
  })).filter(Boolean);
  return { provider: 'gnews', state: 'ok', articles };
}

async function newsData(stage, language) {
  const key = process.env.NEWSDATA_API_KEY;
  if (!key) return { provider: 'newsdata', state: 'not_configured', articles: [] };
  const params = new URLSearchParams({
    category: 'health',
    country: 'bd',
    language,
    q: TOPICS[stage][language],
    // no `timeframe`: it is for paid plans, and the free one refuses the request
    size: '10',
    remove_duplicate: '1',
  });
  const payload = await getJson(`https://newsdata.io/api/2/news?${params}`, { 'X-ACCESS-KEY': key });
  const articles = (payload.results ?? []).map((a) => normalizedArticle({
    title: a.title, description: a.description, url: a.link,
    source: a.source_name, publishedAt: a.pubDate, image: a.image_url, provider: 'newsdata',
  })).filter(Boolean);
  return { provider: 'newsdata', state: 'ok', articles };
}

async function forStage(stage, language = 'en') {
  const safeStage = Object.hasOwn(TOPICS, stage) ? stage : 'pregnant';
  const safeLanguage = language === 'bn' ? 'bn' : 'en';
  const key = `${safeStage}:${safeLanguage}`;
  const saved = cache.get(key);
  if (saved && saved.until > Date.now()) return saved.value;

  const results = await Promise.allSettled([
    gnews(safeStage, safeLanguage),
    newsData(safeStage, safeLanguage),
  ]);
  const providers = results.map((result, i) => {
    const name = i === 0 ? 'gnews' : 'newsdata';
    if (result.status === 'fulfilled') return result.value;
    return { provider: name, state: 'unavailable', articles: [] };
  });
  const deduped = new Map();
  for (const provider of providers) {
    for (const article of provider.articles) {
      if (!deduped.has(article.url)) deduped.set(article.url, article);
    }
  }
  const articles = [...deduped.values()]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, 20);
  const value = {
    articles,
    providers: providers.map(({ provider, state }) => ({ provider, state })),
    updatedAt: new Date().toISOString(),
  };

  // Keep responses briefly to protect provider quotas; retry failures sooner.
  const failed = providers.some((p) => p.state === 'unavailable');
  cache.set(key, { value, until: Date.now() + (failed ? RETRY_MS : CACHE_MS) });
  if (cache.size > 64) cache.delete(cache.keys().next().value);
  return value;
}

module.exports = { forStage };
