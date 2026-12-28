/**
 * Voice Model — turning a recording of her voice into words.
 *
 * The symptom logger has always had a microphone button, driven by the
 * browser's own SpeechRecognition. That works, but it has two limits that
 * matter here: it is Chrome and Edge only, and its Bangla recognition is
 * patchy to absent on most devices — which is the wrong way round for this
 * product, since a woman who would rather speak than type is exactly the one
 * least likely to be typing English.
 *
 * This sends the audio to a transcription service instead, when one is
 * configured. Two kinds, tried in this order:
 *
 *   SARVAM_API_KEY   Sarvam AI, made for the languages of South Asia. In an
 *                    open test of Bangla from Dhaka (riverbornai/bangla-speech-
 *                    to-text-benchmark, September 2026) its previous model got
 *                    7% of the letters wrong, and 8% on medicine. OpenAI's
 *                    gpt-4o-transcribe got 29% and 27%, Whisper 31% and 34%
 *   OPENAI_API_KEY   OpenAI, or any service with the same address and form
 *
 * With both, the second hears what the first could not answer. On a call between
 * two accounts for testing, Google's free Gemini goes before them
 * (ai/geminiClient says why only there).
 *
 * It is deliberately optional: with no key the endpoint says so
 * plainly and the client keeps using the browser, in the same way the risk
 * assessment carries on without the model service.
 *
 * No audio is stored. It is held in memory for the length of one request and
 * then dropped — a recording of a woman describing her symptoms is not
 * something to keep on a disk without a reason to.
 */
const MAX_BYTES = 8 * 1024 * 1024;        // ~8 minutes of opus; far past a symptom list
const TIMEOUT_MS = Number(process.env.VOICE_TIMEOUT_MS) || 30_000;

const gemini = require('./ai/geminiClient');

/** Longest recording Sarvam answers at once; pieces of a call are at most 24 seconds. */
const SARVAM_MAX_SECONDS = 28;

const env = (k) => (process.env[k] || '').trim();

/**
 * The services to try, in order, and with what. All of it from the environment.
 * `people`: the emails of everyone on the call, for the service that is only for tests.
 */
function providers(people) {
  const out = [];
  if (gemini.forTest(people)) {
    out.push({
      ask: askGemini, key: env('GEMINI_API_KEY'), url: gemini.URL, model: env('GEMINI_VOICE_MODEL') || 'gemini-transcribe-1',
    });
  }
  if (env('SARVAM_API_KEY')) {
    out.push({
      ask: askSarvam,
      key: env('SARVAM_API_KEY'),
      url: 'https://api.sarvam.ai/speech-to-text',
      model: env('SARVAM_MODEL') || 'saaras:v4',
    });
  }
  const key = env('OPENAI_API_KEY') || env('VOICE_API_KEY');
  if (key) {
    out.push({
      ask: askOpenAi,
      key,
      url: env('VOICE_API_URL') || 'https://api.openai.com/v1/audio/transcriptions',
      // whisper-1, the earlier default, is switched off by OpenAI on 26 February 2027
      model: env('VOICE_MODEL') || (env('VOICE_API_URL') ? 'whisper-1' : 'gpt-transcribe'),
    });
  }
  return out;
}

/** BCP-47 for the tag we store on her account. */
const LANGUAGE = { en: 'en', bn: 'bn' };

/*
 * Steering the model toward the vocabulary it is about to hear. Without it
 * "braxton hicks" and "pre-eclampsia" come back as approximate nonsense,
 * and the symptom matcher then finds nothing.
 */
const PROMPTS = {
  symptoms: 'Symptoms described by a pregnant woman or a new mother: '
    + 'nausea, heartburn, back ache, swelling, fatigue, headache, cramps, poor sleep, '
    + 'dizziness, bleeding, reduced movement, blurred vision, fever, contractions.',
  consultation: 'A maternity consultation in Bangladesh, in Bangla with English medical words: '
    + 'blood pressure, আয়রন, ক্যালসিয়াম, ফলিক এসিড, ultrasound, হিমোগ্লোবিন, ডায়াবেটিস, '
    + 'pre-eclampsia, trimester, বাচ্চার নড়াচড়া, ব্যথা, রক্তপাত, prescription, follow-up.',
};

/** Words to listen for. Sarvam takes at most 50, each at most 64 characters. */
const KEYTERMS = [
  'blood pressure', 'প্রেসার', 'হিমোগ্লোবিন', 'ডায়াবেটিস', 'সুগার', 'থাইরয়েড', 'ultrasound', 'আল্ট্রাসনোগ্রাম',
  'pre-eclampsia', 'trimester', 'prescription', 'follow-up', 'report', 'delivery', 'সিজার', 'নরমাল ডেলিভারি',
  'আয়রন', 'ক্যালসিয়াম', 'ফলিক এসিড', 'ভিটামিন ডি', 'প্যারাসিটামল', 'নাপা', 'অ্যান্টিবায়োটিক', 'গ্যাসের ওষুধ',
  'ইনসুলিন', 'মেটফরমিন', 'টিটি টিকা', 'ট্যাবলেট', 'ক্যাপসুল', 'মিলিগ্রাম',
  'বাচ্চার নড়াচড়া', 'রক্তপাত', 'পানি ভাঙা', 'বমি বমি ভাব', 'মাথা ব্যথা', 'মাথা ঘোরা', 'পেট ব্যথা', 'পা ফোলা',
  'চোখে ঝাপসা', 'শ্বাসকষ্ট', 'জ্বর', 'বুকের দুধ',
];

async function askGemini(cfg, { file, language }) {
  // it knows a phone's recording by this name
  const mime = file.type === 'audio/mp4' ? 'audio/m4a' : file.type;
  return {
    headers: gemini.headers(),
    body: gemini.bodyOf({
      model: cfg.model,
      input: [{ type: 'audio', data: Buffer.from(await file.arrayBuffer()).toString('base64'), mime_type: mime }],
      generation_config: {
        transcription_config: {
          language_codes: language === 'en' ? ['en-IN', 'bn-BD'] : ['bn-BD', 'en-IN'],
          custom_vocabulary: KEYTERMS,
          mode: { type: 'verbatim' },
        },
      },
    }),
    read: gemini.textOf,
  };
}

function askSarvam(cfg, { file, name, language }) {
  const form = new FormData();
  form.append('file', file, name);
  form.append('model', cfg.model);
  // Bangla in Bangla letters, and the English words doctors use in English
  form.append('mode', 'codemix');
  form.append('language_code', language === 'en' ? 'en-IN' : 'bn-IN');
  if (cfg.model === 'saaras:v4') form.append('keyterms', JSON.stringify(KEYTERMS));
  return {
    headers: { 'api-subscription-key': cfg.key },
    body: form,
    read: (json) => String(json.transcript || '').trim(),
  };
}

function askOpenAi(cfg, { file, name, language, about }) {
  const form = new FormData();
  form.append('file', file, name);
  form.append('model', cfg.model);
  if (/^gpt-transcribe/.test(cfg.model)) {
    // it takes every language that may be heard; a consultation mixes both
    const heard = about === 'consultation' ? ['bn', 'en'] : [LANGUAGE[language]].filter(Boolean);
    heard.forEach((l) => form.append('languages[]', l));
  } else if (LANGUAGE[language]) form.append('language', LANGUAGE[language]);
  form.append('prompt', PROMPTS[about]);
  return {
    headers: { Authorization: `Bearer ${cfg.key}` },
    body: form,
    read: (json) => {
      const text = String(json.text || '').trim();
      // given near-silence, these models sometimes read the hint back
      const echoed = text.length > 12 && PROMPTS[about].includes(text.replace(/[.\s]+$/, ''));
      return echoed ? '' : text;
    },
  };
}

/** One service, one try. */
async function askOnce(cfg, sound) {
  const { headers, body, read } = await cfg.ask(cfg, sound);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(cfg.url, {
      method: 'POST', headers, body, signal: abort.signal,
    });

    if (!res.ok) {
      const said = await res.text().catch(() => '');
      /*
       * Never let the upstream body through untouched: an auth failure from
       * this API echoes part of the key back, and this message ends up in a
       * log and on her screen.
       */
      const reason = res.status === 401 || res.status === 403 ? 'the transcription key was rejected'
        : res.status === 402 ? 'the transcription account has no credit left'
          : res.status === 429 ? 'the transcription service is rate limiting us'
            : `the transcription service answered ${res.status}`;
      const err = new Error(`Could not transcribe — ${reason}`);
      err.code = 'UPSTREAM';
      err.detail = said.slice(0, 200).split(cfg.key).join('***').replace(/sk[-_][A-Za-z0-9_-]+/g, 'sk-***');
      throw err;
    }
    return { text: read(await res.json()), model: cfg.model };
  } catch (err) {
    if (err.name === 'AbortError') {
      const e = new Error('Transcription took too long — please try again or type it');
      e.code = 'TIMEOUT';
      throw e;
    }
    if (!err.code) err.code = 'UPSTREAM';
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  /** Whether a service is configured, for the client to ask before recording. */
  available(people) {
    return providers(people).length > 0;
  },

  /** Whether what these people say goes to the free service, which keeps it. They must be told. */
  isTest: (people) => gemini.forTest(people),

  /** Longest recording worth making, in seconds; null when length does not matter. */
  maxSeconds() {
    const all = providers();
    return all.length === 1 && all[0].ask === askSarvam ? SARVAM_MAX_SECONDS : null;
  },

  /**
   * @param {string} dataUrl  a `data:audio/...;base64,...` recording
   * @param {'en'|'bn'} language  what is probably being spoken, as a hint
   * @param {'symptoms'|'consultation'} about  which vocabulary to expect
   * @param {string[]} people  the emails of everyone on the call
   */
  async transcribe(dataUrl, language = 'en', { about = 'symptoms', people } = {}) {
    const services = providers(people);
    if (!services.length) {
      const err = new Error('No transcription service is configured on this server');
      err.code = 'NOT_CONFIGURED';
      throw err;
    }

    const m = /^data:(audio\/[\w.+-]+)(?:;[\w="., -]+)*;base64,(.+)$/s.exec(String(dataUrl || ''));
    if (!m) throw new Error('That does not look like an audio recording');

    const [, mime, b64] = m;
    const bytes = Buffer.from(b64, 'base64');
    if (!bytes.length) throw new Error('The recording was empty');
    if (bytes.length > MAX_BYTES) throw new Error('That recording is too long');

    // the API infers the container from the filename, so it has to match
    const ext = mime.includes('webm') ? 'webm'
      : mime.includes('ogg') ? 'ogg'
        : mime.includes('mp4') || mime.includes('m4a') ? 'm4a'
          : mime.includes('wav') ? 'wav'
            : 'webm';

    const sound = {
      file: new Blob([bytes], { type: mime }), name: `speech.${ext}`, language, about,
    };
    let failed;
    for (const cfg of services) {
      try {
        return await askOnce(cfg, sound);
      } catch (err) {
        failed = err;
        if (cfg !== services.at(-1)) console.warn(`  [voice] ${cfg.model} failed, trying the next service: ${err.message}`);
      }
    }
    throw failed;
  },
};
