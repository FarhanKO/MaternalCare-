const db = require('../config/db');
const intakeModel = require('./intakeModel');

const DAY = 86400000;
/** 44 weeks: past any pregnancy that is still going on. */
const MAX_DAYS = 308;

// Approximate fetal size references by gestational week
const SIZE_BY_WEEK = {
  4:  ['Poppy seed', '0.1 cm', '< 1 g', '🌱'],   6:  ['Sweet pea', '0.6 cm', '< 1 g', '🟢'],
  8:  ['Raspberry', '1.6 cm', '1 g', '🫐'],      10: ['Strawberry', '3.1 cm', '4 g', '🍓'],
  12: ['Lime', '5.4 cm', '14 g', '🍈'],          14: ['Lemon', '8.7 cm', '43 g', '🍋'],
  16: ['Avocado', '11.6 cm', '100 g', '🥑'],     18: ['Bell pepper', '14.2 cm', '190 g', '🫑'],
  20: ['Banana', '25.6 cm', '300 g', '🍌'],      22: ['Papaya', '27.8 cm', '430 g', '🥭'],
  24: ['Corn cob', '30 cm', '600 g', '🌽'],      26: ['Lettuce head', '35.6 cm', '760 g', '🥬'],
  28: ['Eggplant', '37.6 cm', '1.0 kg', '🍆'],   30: ['Cabbage', '39.9 cm', '1.3 kg', '🥬'],
  32: ['Coconut', '42.4 cm', '1.7 kg', '🥥'],    34: ['Pineapple', '45 cm', '2.1 kg', '🍍'],
  36: ['Honeydew melon', '47.4 cm', '2.6 kg', '🍈'], 38: ['Winter melon', '49.8 cm', '3.0 kg', '🍈'],
  40: ['Watermelon', '51.2 cm', '3.4 kg', '🍉'],
};

/** The size words in Bangla, for a screen that is in Bangla. */
const FRUIT_BN = {
  'Poppy seed': 'পোস্ত দানা', 'Sweet pea': 'মটরদানা', Raspberry: 'রাস্পবেরি', Strawberry: 'স্ট্রবেরি',
  Lime: 'কাগজি লেবু', Lemon: 'বড় লেবু', Avocado: 'অ্যাভোকাডো', 'Bell pepper': 'ক্যাপসিকাম',
  Banana: 'কলা', Papaya: 'পেঁপে', 'Corn cob': 'ভুট্টা', 'Lettuce head': 'লেটুস পাতার গোছা',
  Eggplant: 'বেগুন', Cabbage: 'বাঁধাকপি', Coconut: 'নারকেল', Pineapple: 'আনারস',
  'Honeydew melon': 'বাঙ্গি', 'Winter melon': 'চালকুমড়া', Watermelon: 'তরমুজ',
};

const WEEK_NOTES = {
  24: 'Baby’s hearing is developing fast — they can recognise your voice now.',
  25: 'Baby is practising breathing movements with amniotic fluid.',
  26: 'Baby’s eyes are opening this week and eyelashes are fully formed.',
  27: 'Baby’s brain is growing fast, and they may get hiccups you can feel.',
  28: 'Baby can blink and may respond to light and sound from outside.',
};

/**
 * What is usual at a week, for the weeks without a note of their own. Never
 * how *her* baby is doing: "your baby is growing steadily" stood here, said to
 * every woman at nearly every week, and nothing in this app measures that.
 */
const noteFor = (week) => WEEK_NOTES[week]
  || (week < 13 ? 'The baby’s organs are forming. Take folic acid every day until week 12.'
    : week < 24 ? 'Most women feel the first movements between weeks 16 and 24.'
    : week < 37 ? 'Baby is putting on weight. Get to know the usual pattern of movements, and call if it changes.'
    : 'Full term. Labour can start any day now.');

/** The same notes in Bangla. Kept in step with the English above. */
const WEEK_NOTES_BN = {
  24: 'শিশুর শোনার ক্ষমতা দ্রুত বাড়ছে, সে এখন আপনার গলা চিনতে পারে।',
  25: 'শিশু গর্ভের পানি দিয়ে শ্বাস নেওয়ার অভ্যাস করছে।',
  26: 'এই সপ্তাহে শিশুর চোখ খুলছে, চোখের পাপড়িও পুরোপুরি তৈরি।',
  27: 'শিশুর মস্তিষ্ক দ্রুত বাড়ছে। তার হেঁচকি উঠলে আপনি টের পেতে পারেন।',
  28: 'শিশু এখন চোখের পাতা ফেলতে পারে, বাইরের আলো ও শব্দে সাড়া দিতে পারে।',
};
const noteForBn = (week) => WEEK_NOTES_BN[week]
  || (week < 13 ? 'শিশুর অঙ্গপ্রত্যঙ্গ তৈরি হচ্ছে। ১২ সপ্তাহ পর্যন্ত প্রতিদিন ফলিক অ্যাসিড খান।'
    : week < 24 ? 'বেশির ভাগ মা ১৬ থেকে ২৪ সপ্তাহের মধ্যে প্রথম নড়াচড়া টের পান।'
    : week < 37 ? 'শিশুর ওজন বাড়ছে। তার স্বাভাবিক নড়াচড়ার ধরন চিনে রাখুন, বদলালে ফোন করুন।'
    : 'পূর্ণ মেয়াদ। এখন যেকোনো দিন প্রসব শুরু হতে পারে।');

/**
 * The size table as a plottable series, in numbers rather than display
 * strings.
 *
 * The dashboard used to carry its own copy of these figures as a chart
 * fixture, which had drifted: it showed a week-26 baby at 35.6 cm while the
 * badge beside it read the week-28 row. Serving one table means the curve and
 * the badge cannot disagree, and it is honest about what it is — typical size
 * for a week, not a measurement of her baby.
 */
function growthReference() {
  const grams = (w) => (w.endsWith('kg')
    ? Math.round(parseFloat(w) * 1000)
    : Math.round(parseFloat(w) || 0));
  return Object.entries(SIZE_BY_WEEK)
    .map(([week, [fruit, length, weight]]) => ({
      week: Number(week),
      label: `W${week}`,
      fruit,
      lengthCm: parseFloat(length) || 0,
      weightG: grams(weight),
    }))
    .sort((a, b) => a.week - b.week);
}

/** A Date rendered as its LOCAL calendar day, never shifted through UTC. */
const localISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

module.exports = {
  growthReference,

  /**
   * Record or correct the pregnancy this whole dashboard is derived from.
   *
   * Until this existed there was no way to write an LMP at all: onboarding
   * asked for it, "Edit due date" sent her back to onboarding to change it,
   * and neither saved anything — so every derived figure came from whatever
   * the seed had put there, and a genuinely registered mother had no
   * pregnancy row and therefore no week, no due date and no weight-gain band.
   *
   * One row per mother, so correcting a date updates rather than accumulates.
   * Height and pre-pregnancy weight are optional: they are only needed for the
   * weight-gain range, and a mother who does not know them should still get
   * her week and her due date.
   */
  async save(userId, { lmp, heightCm, preWeightKg } = {}, t = db) {
    const date = String(lmp || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error('A last menstrual period date is needed, as YYYY-MM-DD');
    }

    const when = new Date(`${date}T00:00:00`);
    if (Number.isNaN(when.getTime())) throw new Error('That is not a real date');

    const daysAgo = Math.floor((Date.now() - when.getTime()) / DAY);
    if (daysAgo < 0) throw new Error('That date is in the future');
    // 44 weeks: past any pregnancy that is still ongoing, so a typo in the
    // year is rejected here rather than becoming a week-300 dashboard
    if (daysAgo > MAX_DAYS) throw new Error('That date is more than 44 weeks ago — please check it');

    const num = (v, lo, hi, label) => {
      if (v === undefined || v === null || v === '') return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`That ${label} looks wrong`);
      return n;
    };
    const height = num(heightCm, 100, 220, 'height');
    const weight = num(preWeightKg, 25, 250, 'weight');

    // while a doctor's delivery date is in use her own is only kept beside it;
    // one from a pregnancy that must be over by now no longer counts
    const doctors = `(pregnancies.edd_set_at IS NOT NULL AND pregnancies.lmp >= CURRENT_DATE - ${MAX_DAYS})`;
    await t.run(
      `INSERT INTO pregnancies (user_id, lmp, height_cm, pre_weight_kg)
            VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id) DO UPDATE
              SET lmp = CASE WHEN ${doctors} THEN pregnancies.lmp ELSE EXCLUDED.lmp END,
                  own_lmp = CASE WHEN ${doctors} THEN EXCLUDED.lmp END,
                  edd_set_by = CASE WHEN ${doctors} THEN pregnancies.edd_set_by END,
                  edd_set_at = CASE WHEN ${doctors} THEN pregnancies.edd_set_at END,
                  height_cm = COALESCE(EXCLUDED.height_cm, pregnancies.height_cm),
                  pre_weight_kg = COALESCE(EXCLUDED.pre_weight_kg, pregnancies.pre_weight_kg)`,
      [userId, date, height, weight],
    );
    return this.forUser(userId, t);
  },

  /**
   * The expected delivery date, as her doctor gives it.
   *
   * Only for a mother who is pregnant now; for anyone else nothing is written
   * and the caller gets null. Her own date is put aside the first time.
   */
  async setDueDate(userId, doctorId, dueDate) {
    const date = String(dueDate || '').trim();
    const due = new Date(`${date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(due.getTime()) || due.toISOString().slice(0, 10) !== date) {
      throw new Error('Choose a delivery date');
    }
    const daysIn = 280 - Math.round((due.getTime() - Date.parse(`${localISO(new Date())}T00:00:00Z`)) / DAY);
    if (daysIn < 0) throw new Error('That is more than 40 weeks from today. Please check the date');
    if (daysIn > MAX_DAYS) throw new Error('That is more than 4 weeks ago. Please check the date');

    const row = await db.one(
      `INSERT INTO pregnancies (user_id, lmp, edd_set_by, edd_set_at)
            SELECT u.id, $2::date - 280, $3::int, now() FROM users u
             WHERE u.id = $1 AND u.role = 'mother' AND COALESCE(u.stage, 'pregnant') = 'pregnant'
       ON CONFLICT (user_id) DO UPDATE
              SET own_lmp = CASE WHEN pregnancies.edd_set_at IS NULL THEN pregnancies.lmp ELSE pregnancies.own_lmp END,
                  lmp = EXCLUDED.lmp, edd_set_by = EXCLUDED.edd_set_by, edd_set_at = EXCLUDED.edd_set_at
         RETURNING id`,
      [userId, date, doctorId],
    );
    return row ? this.forUser(userId) : null;
  },

  /** Take the doctor's date away: hers comes back, or she has no dates again. */
  async clearDueDate(userId) {
    await db.tx(async (t) => {
      await t.run('DELETE FROM pregnancies WHERE user_id = $1 AND edd_set_at IS NOT NULL AND own_lmp IS NULL', [userId]);
      await t.run(
        `UPDATE pregnancies SET lmp = own_lmp, own_lmp = NULL, edd_set_by = NULL, edd_set_at = NULL
          WHERE user_id = $1 AND edd_set_at IS NOT NULL`,
        [userId],
      );
    });
    return this.forUser(userId);
  },

  /**
   * Her pregnancy, but only while her stage says she is expecting.
   *
   * The row outlives the pregnancy: once she moves on to "new mother" or
   * "parent" it is still there, and its week keeps counting from the old LMP
   * until it stops at 42 — so a new mother's risk, plan and report were all
   * being built for "week 42". A missing stage is treated as pregnant, the
   * same default the rest of the app uses.
   */
  isExpecting(user) {
    return Boolean(user) && (!user.stage || user.stage === 'pregnant');
  },

  async ongoing(user) {
    return this.isExpecting(user) ? this.forUser(user.id) : null;
  },

  async forUser(userId, t = db) {
    const p = await t.one(
      `SELECT p.*, d.name AS edd_doctor FROM pregnancies p LEFT JOIN doctors d ON d.id = p.edd_set_by
        WHERE p.user_id = $1`,
      [userId],
    );
    if (!p) return null;

    const lmp = new Date(`${p.lmp}T00:00:00`);
    const now = new Date();
    const daysElapsed = Math.floor((now - lmp) / DAY);
    const week = Math.min(42, Math.floor(daysElapsed / 7));
    const dayOfWeek = daysElapsed % 7;
    const edd = new Date(lmp.getTime() + 280 * DAY);
    const daysLeft = Math.max(0, Math.round((edd - now) / DAY));
    const trimester = week < 13 ? 1 : week < 27 ? 2 : 3;
    const progress = Math.min(100, Math.round((daysElapsed / 280) * 100));

    const sizeWeek = Math.max(4, Math.min(40, week - (week % 2)));
    const [fruit, length, weight, emoji] = SIZE_BY_WEEK[sizeWeek] || SIZE_BY_WEEK[40];

    return {
      ...p, week, dayOfWeek, trimester, progress, daysLeft,
      /*
       * Both of these must name the same day.
       *
       * `lmp` is parsed at local midnight, so the due date is a local calendar
       * date. toISOString() converts to UTC first, which in any timezone east
       * of Greenwich lands on the previous day — so this field used to read
       * one day earlier than the eddPretty beside it, and the Guardian app,
       * which takes the ISO one, told a husband a different date to the one
       * his wife could see.
       */
      edd: localISO(edd),
      /** true while the date is the one her doctor set, and who that was */
      eddByDoctor: Boolean(p.edd_set_at),
      eddDoctor: p.edd_doctor ?? null,
      eddPretty: edd.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
      babySize: { fruit, fruitBn: FRUIT_BN[fruit], length, weight, emoji },
      /** the size word for each week still to come, for the phone's weekly panel */
      sizes: Object.fromEntries(Array.from({ length: Math.max(0, 40 - week) }, (_, i) => week + 1 + i)
        .filter((w) => w >= 4).map((w) => [w, SIZE_BY_WEEK[w - (w % 2)][0]])),
      weekNote: noteFor(week),
      weekNoteBn: noteForBn(week),
    };
  },

  /**
   * Weight gain so far, against the range recommended for her starting BMI.
   *
   * This is what `pre_weight_kg` and `height_cm` were recorded for: a number
   * on the scales means little on its own, because the healthy range depends
   * entirely on where she started. Ranges are the Institute of Medicine's
   * 2009 guidance for a single baby, which is what antenatal clinics use.
   *
   * Guidance, not a verdict — the copy says so, and it defers to her doctor.
   */
  async weightGain(userId) {
    const p = await db.one('SELECT * FROM pregnancies WHERE user_id = $1', [userId]);
    if (!p || !p.pre_weight_kg || !p.height_cm) return null;

    const latest = await db.one(
      `SELECT date, weight_kg FROM vitals
       WHERE user_id = $1 AND weight_kg IS NOT NULL ORDER BY date DESC, id DESC LIMIT 1`,
      [userId],
    );
    if (!latest) return null;

    const metres = p.height_cm / 100;
    const bmi = p.pre_weight_kg / (metres * metres);

    const category = bmi < 18.5 ? 'underweight'
      : bmi < 25 ? 'healthy'
      : bmi < 30 ? 'overweight'
      : 'obese';

    const user = await db.one('SELECT * FROM users WHERE id = $1', [userId]);
    const { multiples } = intakeModel.historyFor(user);
    const several = multiples === 'twins' || multiples === 'triplets';

    // total gain expected across the whole pregnancy, in kg (IOM 2009). There
    // is no agreed range for an underweight start with twins, or for three
    // babies or more: those use the nearest one, and are never called "above"
    const TOTAL = (several ? {
      underweight: [16.8, 24.5],
      healthy: [16.8, 24.5],
      overweight: [14.1, 22.7],
      obese: [11.3, 19.1],
    } : {
      underweight: [12.5, 18],
      healthy: [11.5, 16],
      overweight: [7, 11.5],
      obese: [5, 9],
    })[category];
    const noUpper = several && (category === 'underweight' || multiples === 'triplets');

    const { week } = await this.forUser(userId);
    const gained = Math.round((latest.weight_kg - p.pre_weight_kg) * 10) / 10;

    /*
     * Expected gain by *this* week, not by term. Half a kilo to two kilos
     * over the first trimester whatever the category, then a steady weekly
     * rate for the remaining 27 weeks — which is how the IOM tables are built.
     * One figure for both ends stood here, so at week 10 any weight but one
     * was "below" or "above".
     */
    const expectedBy = (wk) => {
      const [low, high] = [[0.5, TOTAL[0]], [2, TOTAL[1]]].map(([first, total]) => {
        const kg = wk <= 13 ? (first * wk) / 13 : first + ((total - first) * (Math.min(wk, 40) - 13)) / 27;
        return Math.round(kg * 10) / 10;
      });
      return { low, high };
    };
    const { low, high } = expectedBy(week);

    // each day she was weighed in this pregnancy, for the chart
    const weighed = await db.sql(
      `SELECT DISTINCT ON (date) date, weight_kg FROM vitals
        WHERE user_id = $1 AND weight_kg IS NOT NULL AND date >= $2 ORDER BY date, id DESC`,
      [userId, p.lmp],
    );
    const weekOf = (date) => Math.round(((new Date(date) - new Date(p.lmp)) / DAY / 7) * 10) / 10;

    // sickness often takes a kilo or two early on; a twentieth of her weight is too much
    const lost = gained <= -0.05 * p.pre_weight_kg;
    const status = lost || gained < low - (week <= 13 ? 2 : 0) ? 'below'
      : gained > high && !noUpper ? 'above' : 'on-track';

    const NOTE = {
      below: 'A little under the usual range for this week. Worth mentioning at your next visit — it is often nothing.',
      'on-track': 'Within the usual range for this week.',
      above: 'A little over the usual range for this week. Your doctor can tell you whether it matters for you.',
    };

    const NOTE_BN = {
      below: 'এই সপ্তাহের স্বাভাবিক সীমার একটু নিচে। পরের সাক্ষাতে ডাক্তারকে জানান, বেশির ভাগ ক্ষেত্রে এটি তেমন কিছু নয়।',
      'on-track': 'এই সপ্তাহের স্বাভাবিক সীমার মধ্যে আছে।',
      above: 'এই সপ্তাহের স্বাভাবিক সীমার একটু ওপরে। আপনার ক্ষেত্রে এটি চিন্তার কি না, ডাক্তার বলতে পারবেন।',
    };

    return {
      preWeightKg: p.pre_weight_kg,
      currentWeightKg: latest.weight_kg,
      measuredOn: latest.date,
      gainedKg: gained,
      bmi: Math.round(bmi * 10) / 10,
      category,
      week,
      expected: { low, high },
      totalRange: { low: TOTAL[0], high: TOTAL[1] },
      /** the same range for every week, so a chart can show where each weight stood */
      band: Array.from({ length: 41 }, (_, wk) => ({ week: wk, ...expectedBy(wk) })),
      weights: weighed.map((r) => ({ date: r.date, week: weekOf(r.date), kg: r.weight_kg })),
      status,
      note: lost
        ? 'You have lost more than a twentieth of your weight. See a doctor this week, or today if you cannot keep fluids down.'
        : `${NOTE[status]}${several ? ` This is the range for ${multiples === 'twins' ? 'twins' : 'twins; there is no agreed one for three or more, so ask your doctor'}.` : ''}`,
      noteBn: lost
        ? 'আপনার ওজনের বিশ ভাগের এক ভাগের বেশি কমে গেছে। এই সপ্তাহেই ডাক্তার দেখান, আর পানিও পেটে না থাকলে আজই।'
        : `${NOTE_BN[status]}${several ? (multiples === 'twins' ? ' এটি যমজ সন্তানের জন্য নির্ধারিত সীমা।' : ' এটি যমজ সন্তানের সীমা; তিন বা তার বেশি সন্তানের জন্য সর্বসম্মত সীমা নেই, তাই ডাক্তারকে জিজ্ঞেস করুন।') : ''}`,
    };
  },

  /** Per-week journey timeline entries around the current week */
  timeline(week) {
    const items = [
      { week: 12, label: 'First trimester screening', icon: '🩺' },
      { week: 20, label: 'Anatomy ultrasound scan', icon: '🖥️' },
      { week: 26, label: 'Glucose tolerance test', icon: '🧪' },
      { week: 28, label: 'Tdap vaccination & Rh check', icon: '💉' },
      { week: 32, label: 'Growth scan & position check', icon: '📏' },
      { week: 36, label: 'Group B strep screening', icon: '🔬' },
      { week: 40, label: 'Estimated delivery date', icon: '👶' },
    ];
    return items.map(i => ({ ...i, state: i.week < week ? 'done' : i.week === week ? 'now' : 'next' }));
  },
};
