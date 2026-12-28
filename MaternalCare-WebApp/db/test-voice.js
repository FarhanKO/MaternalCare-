/**
 * Speech to text (models/voiceModel) with a stand-in for the network: which
 * service is asked, with what, and who hears it when the first one cannot.
 *
 *   npm run voice:test        no database, no key, nothing is sent
 */
const assert = require('node:assert/strict');

const KEYS = ['SARVAM_API_KEY', 'SARVAM_MODEL', 'OPENAI_API_KEY', 'VOICE_API_KEY', 'VOICE_API_URL', 'VOICE_MODEL',
  'GEMINI_API_KEY', 'GEMINI_TESTERS', 'GEMINI_VOICE_MODEL', 'GEMINI_SUMMARY_MODEL',
  'SUMMARY_API_URL', 'SUMMARY_API_KEY', 'ANTHROPIC_API_KEY'];
const only = (set) => { KEYS.forEach((k) => delete process.env[k]); Object.assign(process.env, set); };
// loaded with the summary's privacy check, never connected to
process.env.DATABASE_URL = 'postgres://nobody@127.0.0.1:1/none';
const voice = require('../models/voiceModel');
const summary = require('../models/ai/summaryClient');

const AUDIO = `data:audio/webm;codecs=opus;base64,${Buffer.from('not really sound').toString('base64')}`;
let asked = [];
let answers = {};
globalThis.fetch = async (url, { headers, body }) => {
  const host = new URL(url).hostname;
  asked.push({ host, headers, form: body });
  const [status, json] = answers[host];
  return new Response(JSON.stringify(json), { status });
};
console.warn = () => {};

let passed = 0;
async function test(name, fn) {
  asked = [];
  await fn();
  passed += 1;
  console.log(`  ok   ${name}`);
}

(async () => {
  await test('with no key it says so', async () => {
    only({});
    assert.equal(voice.available(), false);
    await assert.rejects(voice.transcribe(AUDIO, 'bn'), { code: 'NOT_CONFIGURED' });
  });

  await test('Sarvam is asked first, for Bangla with English words in it', async () => {
    only({ SARVAM_API_KEY: 'sk_one', OPENAI_API_KEY: 'sk-two' });
    answers = { 'api.sarvam.ai': [200, { transcript: ' আপনার blood pressure একটু বেশি ' }] };
    const r = await voice.transcribe(AUDIO, 'bn', { about: 'consultation' });
    assert.deepEqual(r, { text: 'আপনার blood pressure একটু বেশি', model: 'saaras:v4' });
    assert.equal(asked.length, 1);
    const { headers, form } = asked[0];
    assert.equal(headers['api-subscription-key'], 'sk_one');
    assert.equal(form.get('mode'), 'codemix');
    assert.equal(form.get('language_code'), 'bn-IN');
    assert.equal(form.get('file').name, 'speech.webm');
    const terms = JSON.parse(form.get('keyterms'));
    assert.ok(terms.length <= 50 && terms.every((t) => t.length <= 64));
    assert.equal(voice.maxSeconds(), null);
  });

  await test('  and OpenAI hears what Sarvam could not answer', async () => {
    answers = { 'api.sarvam.ai': [402, { error: 'no credit' }], 'api.openai.com': [200, { text: 'মাথা ব্যথা' }] };
    const r = await voice.transcribe(AUDIO, 'bn', { about: 'consultation' });
    assert.equal(r.text, 'মাথা ব্যথা');
    assert.deepEqual(asked.map((a) => a.host), ['api.sarvam.ai', 'api.openai.com']);
    assert.deepEqual(asked[1].form.getAll('languages[]'), ['bn', 'en']);
  });

  await test('Sarvam alone has a longest recording, and its key stays out of the error', async () => {
    only({ SARVAM_API_KEY: 'sk_secret' });
    assert.equal(voice.maxSeconds(), 28);
    answers = { 'api.sarvam.ai': [403, { error: 'bad key sk_secret' }] };
    await assert.rejects(voice.transcribe(AUDIO, 'en'), (err) => err.code === 'UPSTREAM' && !`${err.message}${err.detail}`.includes('secret'));
    assert.equal(asked[0].form.get('language_code'), 'en-IN');
  });

  await test('OpenAI alone works as before, and its own hint is not her words', async () => {
    only({ OPENAI_API_KEY: 'sk-two' });
    answers = { 'api.openai.com': [200, { text: 'A maternity consultation in Bangladesh' }] };
    assert.equal((await voice.transcribe(AUDIO, 'bn', { about: 'consultation' })).text, '');
    assert.equal(asked[0].headers.Authorization, 'Bearer sk-two');
  });

  const GOOGLE = 'generativelanguage.googleapis.com';
  const said = (text) => ({ status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text }] }] });
  const pair = ['Doctor@test.example', 'mother@test.example'];
  const free = { GEMINI_API_KEY: 'AIza-free', GEMINI_TESTERS: 'doctor@test.example, mother@test.example' };

  await test('free Gemini hears a call between two test accounts', async () => {
    only(free);
    answers = { [GOOGLE]: [200, said(' আপনার pressure মেপেছেন? ')] };
    assert.equal(voice.available(pair), true);
    assert.equal(voice.isTest(pair), true);
    const mp4 = AUDIO.replace('audio/webm;codecs=opus', 'audio/mp4');
    const r = await voice.transcribe(mp4, 'bn', { about: 'consultation', people: pair });
    assert.deepEqual(r, { text: 'আপনার pressure মেপেছেন?', model: 'gemini-transcribe-1' });
    assert.equal(asked[0].headers['x-goog-api-key'], 'AIza-free');
    const sent = JSON.parse(asked[0].form);
    assert.equal(sent.store, false);
    assert.equal(sent.input[0].mime_type, 'audio/m4a');
    assert.equal(Buffer.from(sent.input[0].data, 'base64').toString(), 'not really sound');
    assert.deepEqual(sent.generation_config.transcription_config.language_codes, ['bn-BD', 'en-IN']);
  });

  await test('  and never one with anybody else on it, or the symptom logger', async () => {
    for (const people of [undefined, [], [pair[0]].concat('real@patient.example'), [pair[0], null]]) {
      assert.equal(voice.isTest(people), false);
      assert.equal(voice.available(people), false);
      assert.equal(summary.available(people), false);
      await assert.rejects(voice.transcribe(AUDIO, 'bn', { people }), { code: 'NOT_CONFIGURED' });
      await assert.rejects(summary.complete('words', 'who', people));
    }
    only({ GEMINI_API_KEY: 'AIza-free' });
    assert.equal(voice.isTest(pair), false);
    // the demo accounts need no list, but only with each other
    assert.equal(voice.isTest(['ayesha@example.com', 'doctor@demo.maternalcare.app']), true);
    assert.equal(voice.isTest(['real@patient.example', 'doctor@demo.maternalcare.app']), false);
    assert.equal(voice.isTest(['x@example.com.evil.org', 'doctor@demo.maternalcare.app']), false);
    assert.equal(asked.length, 0);
  });

  await test('  its error keeps the key out, and the next service is tried', async () => {
    only(free);
    answers = { [GOOGLE]: [400, { error: 'API key AIza-free not valid' }] };
    await assert.rejects(voice.transcribe(AUDIO, 'bn', { people: pair }), (err) => !`${err.message}${err.detail}`.includes('AIza-free'));
    only({ ...free, OPENAI_API_KEY: 'sk-two' });
    answers = { [GOOGLE]: [429, {}], 'api.openai.com': [200, { text: 'মাথা ব্যথা' }] };
    assert.equal((await voice.transcribe(AUDIO, 'bn', { people: pair })).text, 'মাথা ব্যথা');
  });

  await test('  and it writes that call\'s summary when no other AI can', async () => {
    only(free);
    answers = { [GOOGLE]: [200, said('- মাথা ব্যথা')] };
    assert.equal(await summary.complete('words', 'who', pair), '- মাথা ব্যথা');
    const sent = JSON.parse(asked[0].form);
    assert.equal(sent.model, 'gemini-3.5-flash-lite');
    assert.equal(sent.store, false);
  });

  console.log(`\n  ${passed} passed\n`);
})().catch((err) => { console.error(err); process.exit(1); });
