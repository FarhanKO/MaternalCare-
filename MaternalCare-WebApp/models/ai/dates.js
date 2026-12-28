/** Calendar days as YYYY-MM-DD, counted without a clock or a time zone. */
const DAY = 86400000;
const shift = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

module.exports = { DAY, shift, daysBetween };
