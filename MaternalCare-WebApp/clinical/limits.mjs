/**
 * The numbers. Every limit the app applies to a reading lives here and nowhere
 * else, so the dashboard, the doctor's list, the care plan and the alerts
 * cannot disagree about the same blood pressure.
 *
 * In each table the first row that matches wins, so rows run worst first.
 * `points` feed the risk score: 55 and over is High, 25 and over is Medium.
 * `confirm: true` marks a cut-off for which no source could be opened.
 */

/** Pregnant, or within about 12 weeks of a birth or loss. */
const BP_CARE = [
  { band: 'crisis', sys: 160, dia: 110, level: 'emergency', points: 85, src: 'acog_bp' },
  { band: 'high', sys: 140, dia: 90, level: 'today', points: 60, src: 'who_pe' },
  { band: 'raised', sys: 130, dia: 85, level: 'watch', points: 20, src: 'mewc' },
];
/** Everyone else. */
const BP_OTHER = [
  { band: 'crisis', sys: 180, dia: 120, level: 'emergency', points: 85, src: 'convention', confirm: true },
  { band: 'high', sys: 160, dia: 110, level: 'today', points: 60, src: 'convention', confirm: true },
  { band: 'high', sys: 140, dia: 90, level: 'soon', points: 40, src: 'who_pe' },
  { band: 'raised', sys: 130, dia: 85, level: 'watch', points: 20, src: 'mewc' },
];
/** Below these. */
const BP_LOW = [
  { band: 'very_low', sys: 80, dia: 40, level: 'emergency', points: 85, src: 'convention', confirm: true },
  { band: 'low', sys: 90, dia: 50, level: 'today', points: 40, src: 'mewc' },
  { band: 'lowish', sys: 0, dia: 60, level: 'watch', points: 5, src: 'convention', confirm: true },
];

/** Fasting glucose, mg/dL. `min`: this or more. `under`: less than this. */
const SUGAR_CARE = [
  { band: 'very_low', under: 54, level: 'emergency', points: 85, src: 'convention', confirm: true },
  { band: 'low', under: 70, level: 'today', points: 40, src: 'nhs_hypo' },
  { band: 'crisis', min: 300, level: 'emergency', points: 85, src: 'convention', confirm: true },
  { band: 'very_high', min: 200, level: 'today', points: 60, src: 'convention', confirm: true },
  { band: 'high', min: 126, level: 'today', points: 45, src: 'gdm_targets' },
  { band: 'raised', min: 95, level: 'soon', points: 18, src: 'gdm_targets' },
];
const SUGAR_OTHER = [
  ...SUGAR_CARE.slice(0, 4),
  { band: 'high', min: 126, level: 'soon', points: 40, src: 'convention', confirm: true },
  { band: 'raised', min: 100, level: 'watch', points: 10, src: 'convention', confirm: true },
];

/** Her temperature, °C. */
const TEMP = [
  { band: 'very_low', under: 35, level: 'emergency', points: 85, src: 'convention', confirm: true },
  { band: 'low', under: 35.5, level: 'today', points: 40, src: 'mewc' },
  { band: 'high_fever', min: 40, level: 'emergency', points: 85, src: 'convention', confirm: true },
  { band: 'fever', min: 38, level: 'today', points: 40, src: 'cdc' },
  { band: 'raised', min: 37.5, level: 'watch', points: 10, src: 'mewc' },
];

/** Her resting pulse. */
const HEART = [
  { band: 'very_low', under: 40, level: 'emergency', points: 85, src: 'mewc' },
  { band: 'low', under: 50, level: 'today', points: 40, src: 'mewc' },
  { band: 'very_high', min: 131, level: 'emergency', points: 85, src: 'mewc' },
  { band: 'high', min: 121, level: 'today', points: 40, src: 'mewc' },
  { band: 'raised', min: 101, level: 'watch', points: 10, src: 'mewc' },
];

/** The baby's heartbeat before birth. 110 to 160 is normal, both ends included. */
const FETAL = [
  { band: 'very_low', under: 110, level: 'emergency', points: 85, src: 'convention', confirm: true },
  { band: 'very_high', min: 180, level: 'emergency', points: 85, src: 'convention', confirm: true },
  { band: 'high', min: 161, level: 'today', points: 40, src: 'convention', confirm: true },
];

export const LIMITS = {
  bp: { care: BP_CARE, other: BP_OTHER, low: BP_LOW },
  sugar: { care: SUGAR_CARE, other: SUGAR_OTHER },
  temp: TEMP,
  heart: HEART,
  fetal: FETAL,
};

/**
 * How long a reading still says something about her, in days. After `acute` an
 * emergency reading becomes "measure again today"; after `keep` it is as if it
 * was never taken.
 */
export const FRESH = {
  bp: { acute: 3, keep: 60 },
  sugar: { acute: 2, keep: 30 },
  temp: { acute: 1, keep: 3 },
  heart: { acute: 1, keep: 7 },
  fetal: { acute: 1, keep: 7 },
};

/** What the form will accept. Wide enough that a real emergency can be saved. */
export const ACCEPT = {
  systolic: { min: 50, max: 280, unit: 'mmHg' },
  diastolic: { min: 20, max: 180, unit: 'mmHg' },
  sugar: { min: 20, max: 800, unit: 'mg/dL' },
  weight_kg: { min: 25, max: 250, unit: 'kg' },
  temp_c: { min: 30, max: 45, unit: '°C' },
  fetal_bpm: { min: 50, max: 240, unit: 'bpm' },
  heart_bpm: { min: 30, max: 220, unit: 'bpm' },
};

export function band(rows, value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return null;
  const v = Number(value);
  return rows.find((r) => (r.under !== undefined ? v < r.under : v >= r.min)) || null;
}

export function bpBand(systolic, diastolic, care) {
  const s = Number.isFinite(systolic) ? systolic : null;
  const d = Number.isFinite(diastolic) ? diastolic : null;
  if (s === null && d === null) return null;
  const up = (care ? BP_CARE : BP_OTHER).find((r) => (s !== null && s >= r.sys) || (d !== null && d >= r.dia));
  if (up && up.band !== 'raised') return up;
  const low = BP_LOW.find((r) => (s !== null && s < r.sys) || (d !== null && d < r.dia));
  // 135/45 is both; the low number is the one that needs someone today
  if (low && (!up || low.band !== 'lowish')) return low;
  return up || null;
}

/** Danger limits for a baby or child, by age in months. */
export const CHILD_LIMITS = {
  /** °C. Under 2 months WHO counts 37.5 armpit as fever; we act from there. */
  temp(value, ageMonths) {
    const v = Number(value);
    if (value === null || value === undefined || !Number.isFinite(v)) return null;
    const m = ageMonths ?? 0;
    if (v < 35.5) return { band: 'low', level: 'emergency', src: 'imci' };
    if (v < 36) return { band: 'low', level: m < 3 ? 'emergency' : 'today', src: 'nhs_ill' };
    if (v < 36.5 && m < 2) return { band: 'lowish', level: 'watch', src: 'imci' };
    if (v >= 41) return { band: 'very_high', level: 'emergency', src: 'convention', confirm: true };
    if (m < 3 && v >= 38) return { band: 'fever_young', level: 'emergency', src: 'nhs_fever' };
    if (m < 2 && v >= 37.5) return { band: 'fever_young', level: 'today', src: 'imci' };
    if (m < 6 && v >= 39) return { band: 'fever_young', level: 'emergency', src: 'nhs_fever' };
    if (v >= 39) return { band: 'fever_high', level: 'today', src: 'imci' };
    if (v >= 38) return { band: 'fever', level: m < 6 ? 'today' : 'soon', src: 'nhs_fever' };
    if (v >= 37.5) return { band: 'warm', level: 'watch', src: 'imci' };
    return null;
  },
  /** Breaths in one minute, counted while calm. */
  breaths(value, ageMonths) {
    const v = Number(value);
    if (value === null || value === undefined || !Number.isFinite(v)) return null;
    const m = ageMonths ?? 0;
    const fast = m < 2 ? 60 : m < 12 ? 50 : 40;
    if (v >= fast) return { band: 'fast', level: 'emergency', src: 'imci' };
    if (m < 2 && v < 30) return { band: 'slow', level: 'emergency', src: 'imci' };
    return null;
  },
  /** Feeds in 24 hours. Only young babies are counted this way. */
  feeds(value, ageMonths) {
    const v = Number(value);
    if (value === null || value === undefined || !Number.isFinite(v)) return null;
    const m = ageMonths ?? 0;
    if (v === 0) return { band: 'none', level: m < 2 ? 'emergency' : 'today', src: 'imci' };
    if (m < 2 && v < 6) return { band: 'few', level: 'today', src: 'imci' };
    if (m < 2 && v < 8) return { band: 'fewish', level: 'watch', src: 'imci' };
    return null;
  },
  /** Wet nappies in 24 hours. */
  wetNappies(value, ageMonths) {
    const v = Number(value);
    if (value === null || value === undefined || !Number.isFinite(v)) return null;
    const m = ageMonths ?? 0;
    if (m >= 36) return v === 0 ? { band: 'none', level: 'today', src: 'nhs_ill' } : null;
    if (v === 0) return { band: 'none', level: 'emergency', src: 'nhs_ill' };
    if (m < 12 && v < 4) return { band: 'few', level: 'today', src: 'nhs_dehyd' };
    if (m >= 12 && v < 3) return { band: 'few', level: 'today', src: 'nhs_dehyd' };
    return null;
  },
};
