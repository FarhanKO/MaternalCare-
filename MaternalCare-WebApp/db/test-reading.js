/**
 * The weekly reading (frontend/src/data/reading.ts): every article is whole in
 * both languages, and the list follows her stage, her week and her own record.
 *
 *   npm run reading:test        no database and no network
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

// newsModel, asked for its subjects only, wants an address and never uses it
process.env.DATABASE_URL ||= 'postgres://none@127.0.0.1:1/none';
const frontend = path.join(__dirname, '..', 'frontend');
const { buildSync } = require(require.resolve('esbuild', { paths: [frontend, require.resolve('vite', { paths: [frontend] })] }));

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'reading-')), 'reading.cjs');
buildSync({
  stdin: {
    contents: `export * from '@/data/reading'; export { default as en } from '@/data/articles/en'; export { default as bn } from '@/data/articles/bn';`,
    resolveDir: frontend, loader: 'ts',
  },
  bundle: true, format: 'cjs', platform: 'node', outfile: out, alias: { '@': path.join(frontend, 'src') },
});
const {
  ARTICLES, SOURCES, READING_FIRST, readingFor, en, bn,
} = require(out);
fs.rmSync(path.dirname(out), { recursive: true, force: true });

const STAGES = ['planning', 'pregnant', 'new-mother', 'parent', 'loss'];
const SUBJECTS = Object.keys(require('../models/newsModel').SUBJECTS);
const ids = (...args) => readingFor(...args).items.map((a) => a.id);
let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`  ok   ${name}`); };

test('every article is whole in English and in Bangla, and names a source', () => {
  const all = ARTICLES.map((a) => a.id).sort();
  assert.equal(new Set(all).size, all.length, 'an id is used twice');
  assert.deepEqual(Object.keys(en).sort(), all);
  assert.deepEqual(Object.keys(bn).sort(), all);
  for (const a of ARTICLES) {
    assert.match(SOURCES[a.source].url, /^https:\/\//, a.id);
    assert.match(a.title.bn, /[ঀ-৿]/, a.id);
    assert.equal(bn[a.id].steps.length, en[a.id].steps.length, `${a.id}: steps differ`);
    assert.equal(Boolean(bn[a.id].caution), Boolean(en[a.id].caution), `${a.id}: warning in one language only`);
    for (const s of [bn[a.id].hook, bn[a.id].why, ...bn[a.id].steps.flat()]) assert.match(s, /[ঀ-৿]/, `${a.id}: ${s}`);
  }
});

test('each stage has reading of its own', () => {
  const firsts = STAGES.map((s) => ids(s, s === 'pregnant' ? 20 : null).slice(0, 3));
  assert.equal(new Set(firsts.flat()).size, firsts.flat().length);
});

test('same week, different readings: a different article first', () => {
  for (const week of [6, 20, 30, 42]) {
    const firsts = [['pressure'], ['sugar'], ['iron'], ['mind']].map((i) => ids('pregnant', week, i)[0]);
    assert.equal(new Set(firsts).size, 4, `week ${week}: ${firsts}`);
  }
});

test('whatever her record points to, in any stage, an article on it leads', () => {
  for (const stage of STAGES) for (const subject of SUBJECTS) {
    // a loss or a plan brings no vaccines, see newsModel.interestsOf
    if (subject === 'vaccine' && ['planning', 'loss'].includes(stage)) continue;
    for (const week of stage === 'pregnant' ? [null, 5, 24, 42] : [null]) {
      const first = readingFor(stage, week, [subject]).items[0];
      assert.equal(first.subject, subject, `${stage} ${week} ${subject}: ${first.id}`);
    }
  }
});

test('the week counts: past the due date is there at 42 weeks, and early advice is not', () => {
  assert.equal(ids('pregnant', 42)[0], 'p-overdue');
  assert.ok(ids('pregnant', 42, ['pressure', 'sugar']).slice(0, 3).includes('p-overdue'));
  assert.ok(!ids('pregnant', 42).includes('a-nausea'));
  assert.ok(!ids('pregnant', 10).includes('p-overdue'));
  assert.equal(ids('pregnant', 43)[0], 'p-overdue');
});

test('the warning signs are always among the four shown at first, and so is each thing of hers', () => {
  assert.equal(READING_FIRST, 4);
  const sets = [[], ...SUBJECTS.flatMap((x) => [[x], ...SUBJECTS.filter((y) => y !== x).map((y) => [x, y])])];
  for (const hers of sets) {
    for (const w of [null, ...Array.from({ length: 42 }, (_, i) => i + 1)]) {
      const four = readingFor('pregnant', w, hers).items.slice(0, READING_FIRST);
      assert.ok(four.some((a) => a.id === 'p-danger'), `week ${w} ${hers}`);
      for (const x of hers) assert.ok(four.some((a) => a.subject === x), `week ${w} ${hers}: no ${x}`);
    }
    const mother = ids('new-mother', null, hers).slice(0, READING_FIRST);
    assert.ok(mother.includes('m-danger') && mother.includes('m-newborn'), `new mother ${hers}`);
    const all = ids('new-mother', null, hers);
    for (const x of hers) assert.ok(readingFor('new-mother', null, hers).items.slice(0, READING_FIRST).some((a) => a.subject === x), `new mother ${hers}: no ${x}`);
    assert.equal(new Set(all).size, all.length, `new mother ${hers}: one is there twice`);
  }
});

test('after a loss nothing is about babies or a pregnancy', () => {
  for (const a of readingFor('loss', 30, SUBJECTS).items) {
    if (a.id.startsWith('e-')) continue; // written for a loss
    const said = JSON.stringify([a.title, en[a.id], bn[a.id], SOURCES[a.source].name]);
    assert.doesNotMatch(said, /bab(y|ies)|pregnan|birth|newborn|breast|child|বাচ্চা|গর্ভ|প্রসব|নবজাতক|শিশু|বুকের দুধ/i, a.id);
  }
  const forBabies = ARTICLES.filter((a) => a.stages.some((s) => ['pregnant', 'new-mother', 'parent'].includes(s)) && !a.id.startsWith('g-'));
  assert.ok(forBabies.every((a) => !a.stages.includes('loss')));
});

console.log(`\n  ${passed} passed\n`);
