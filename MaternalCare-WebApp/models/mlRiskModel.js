/**
 * ML Risk Model — the trained random forest, as a second opinion for a doctor.
 *
 * The forest is trained in Python (`ml-service/`) and written to
 * `data/riskForest.json` by `ml-service/export_forest.py`. It is only sums and
 * comparisons, so it runs here: the website needs no Python, no second server
 * and no port. `npm run ml:check` replays scikit-learn's own answers and fails
 * if this file disagrees with any of them.
 *
 * It never decides anything. `riskModel` (the written rules) is what every
 * screen acts on, for two reasons:
 *
 *   * The rules can say why. A forest returns a class and nothing else.
 *   * The forest learned from 451 records and called 5 of 23 high-risk women
 *     low when it was tested. So it may add concern, never take it away, and
 *     only a clinician is shown what it said.
 */
const path = require('path');

const FILE = path.join(__dirname, 'data', 'riskForest.json');

/** Read once, on the first question: most requests never ask. */
let loaded = null;
function forest() {
  if (!loaded) loaded = require(FILE);
  return loaded;
}

/** The dataset says "mid risk"; every screen here says "medium". */
const TO_APP = { 'low risk': 'low', 'mid risk': 'medium', 'high risk': 'high' };
const LABEL = { low: 'Low Risk', medium: 'Medium Risk', high: 'High Risk' };

// the app stores mg/dL and °C; the dataset was published in mmol/L and °F
const MG_DL_PER_MMOL = 18.018;

/** What the forest saw in training. It cannot speak to anything above this. */
const TRAINED_RANGE = {
  age: [10, 70],
  systolic: [70, 160],
  diastolic: [49, 100],
  sugar: [6 * MG_DL_PER_MMOL, 19 * MG_DL_PER_MMOL],
  tempC: [36.6, 39.5],
  heartBpm: [40, 200],
};
const MEDIAN_HEART_BPM = 76;
const NEEDED = ['age', 'systolic', 'diastolic', 'sugar', 'tempC'];

const given = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/** Class probabilities for one row, in the dataset's own units and order. */
function probabilities(row) {
  const m = forest();
  // scikit-learn compares single-precision features with double thresholds
  const x = row.map((v, i) => Math.fround((v - m.mean[i]) / m.scale[i]));
  const sum = m.classes.map(() => 0);
  for (const t of m.trees) {
    let n = 0;
    while (t.l[n] >= 0) n = x[t.f[n]] <= t.t[n] ? t.l[n] : t.r[n];
    t.v[n].forEach((p, k) => { sum[k] += p; });
  }
  return sum.map((s) => s / m.trees.length);
}

module.exports = {
  probabilities,

  /** How it was trained and how well it scores, duplicates and all. */
  card: () => forest().metrics,

  health: () => ({ up: true, trainedOnRows: forest().metrics.rows_used }),

  /**
   * Classify one set of vitals.
   *
   * Three kinds of answer, because they mean different things to a reader:
   *   available: true          a class, and how sure
   *   missing: ['sugar', …]    these have not been measured, so it was not asked
   *   refused: true            a reading is beyond anything it was trained on
   *
   * Below the trained range a reading is healthier than any it saw (the
   * dataset has no normal glucose at all), so the lowest seen value stands in
   * and `clamped` says so. Above it, a stand-in would hide the severity.
   */
  predict(readings) {
    const missing = NEEDED.filter((k) => !given(readings[k]));
    if (missing.length) return { available: false, missing };

    const imputed = [];
    const clamped = [];
    const used = {};
    for (const [field, [low, high]] of Object.entries(TRAINED_RANGE)) {
      let v = Number(readings[field]);
      if (field === 'heartBpm' && !given(readings.heartBpm)) {
        v = MEDIAN_HEART_BPM;
        imputed.push('heartBpm');
      }
      if (v > high) return { available: false, refused: true, field };
      if (v < low) {
        clamped.push({ field, given: v, used: low });
        v = low;
      }
      used[field] = v;
    }
    if (Number(readings.systolic) <= Number(readings.diastolic)) {
      return { available: false, refused: true, field: 'systolic' };
    }

    const p = probabilities([
      used.age, used.systolic, used.diastolic,
      used.sugar / MG_DL_PER_MMOL, (used.tempC * 9) / 5 + 32, used.heartBpm,
    ]);
    const { classes, metrics } = forest();
    const best = p.indexOf(Math.max(...p));
    const level = TO_APP[classes[best]];
    const round = (n) => Math.round(n * 10000) / 10000;
    return {
      available: true,
      level,
      label: LABEL[level],
      confidence: round(p[best]),
      probabilities: Object.fromEntries(classes.map((c, i) => [TO_APP[c], round(p[i])])),
      imputed,
      clamped,
      quality: {
        trained_on_rows: metrics.rows_used,
        cv_f1_macro: metrics.cv_f1_macro_mean,
        test_accuracy: metrics.test_accuracy,
        high_risk_recall: metrics.per_class['high risk'].recall,
      },
    };
  },

  /**
   * The two opinions, and whether they agree. 'model-higher' is the direction
   * worth acting on. 'rules-higher' changes nothing: the rules stand.
   */
  compare(rule, ml) {
    // with no blood pressure the rules have no opinion to compare
    if (!rule || rule.level === 'unknown' || !ml?.available) return { agreement: 'unavailable', note: null };
    const ORDER = { low: 0, medium: 1, high: 2 };
    const delta = ORDER[ml.level] - ORDER[rule.level];
    if (delta === 0) return { agreement: 'agree', note: 'The trained model reads this the same way as the rules.' };
    if (delta > 0) return { agreement: 'model-higher', note: 'The trained model reads this higher than the rules do. Worth a closer look.' };
    return { agreement: 'rules-higher', note: 'The trained model reads this lower. It learned from few records and misses some high-risk women, so the rules stand.' };
  },
};
