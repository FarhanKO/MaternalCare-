/**
 * The trained forest, run in Node, against scikit-learn's own answers.
 *
 *   npm run ml:check
 *
 * No database and no Python. The answers were written by
 * `ml-service/export_forest.py` when the forest was exported.
 */
const { check, section, done } = require('./test-clinical-rules');
const ml = require('../models/mlRiskModel');
const { x, p } = require('../models/data/riskForest.check.json');

section('the forest answers as scikit-learn does');
const top = (a) => a.indexOf(Math.max(...a));
const mine = x.map(ml.probabilities);
const off = Math.max(...mine.flatMap((row, i) => row.map((v, k) => Math.abs(v - p[i][k]))));
check(`${x.length} readings, same probabilities`, x.length === 300 && off < 1e-9, off);
check('and the same class each time', mine.every((row, i) => top(row) === top(p[i])));

section('what it is asked, and when it will not answer');
const WELL = { age: 24, systolic: 110, diastolic: 70, sugar: 92, tempC: 36.7, heartBpm: 74 };
const UNWELL = { age: 40, systolic: 150, diastolic: 98, sugar: 240, tempC: 37.2, heartBpm: 88 };
const well = ml.predict(WELL);
const unwell = ml.predict(UNWELL);
check('a well woman reads low', well.level === 'low', well);
check('an unwell one reads high', unwell.level === 'high', unwell);
check('probabilities add up to one', Math.abs(Object.values(unwell.probabilities).reduce((a, b) => a + b, 0) - 1) < 0.001);
check('a glucose healthier than its data is said to be stood in for', well.clamped.some((c) => c.field === 'sugar' && c.given === 92), well.clamped);
check('a missing pulse is assumed, and said', ml.predict({ ...WELL, heartBpm: null }).imputed.includes('heartBpm'));
const gaps = ml.predict({ ...WELL, sugar: null, tempC: '' });
check('missing readings are named, not read as zero', !gaps.available && gaps.missing.join() === 'sugar,tempC', gaps);
check('a glucose of 400 is refused, not lowered', ml.predict({ ...WELL, sugar: 400 }).refused === true);
check('so is a pressure the wrong way round', ml.predict({ ...WELL, systolic: 75, diastolic: 90 }).refused === true);

section('it can add concern, never take it away');
const says = (rule, level) => ml.compare({ level: rule }, { available: true, level }).agreement;
check('higher than the rules is pointed out', says('low', 'high') === 'model-higher');
check('lower leaves the rules standing', says('high', 'low') === 'rules-higher' && /rules stand/.test(ml.compare({ level: 'high' }, { available: true, level: 'low' }).note));
check('nothing to compare without a blood pressure', says('unknown', 'low') === 'unavailable');

done();
