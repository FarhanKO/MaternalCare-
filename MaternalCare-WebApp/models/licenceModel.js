/**
 * Licence Model — one licence number: how it is written, and what a register
 * that answers programs says about it.
 *
 * A look-up never verifies anybody. It says a number exists and whose name is
 * on it, and anyone can copy a number off a prescription. An admin still
 * decides that the person here is the person there (doctorCheckModel).
 */
const { registerFor } = require('../config/registers');

const NPI_URL = 'https://npiregistry.cms.hhs.gov/api/';
const TIMEOUT_MS = 8000;

const bare = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** The number as the register writes it: digits alone at BMDC mean a doctor's "A" number. */
function normal(country, number) {
  const n = bare(number);
  return country === 'BD' && /^\d{1,6}$/.test(n) ? `A${n}` : n;
}

/** The same licence written two ways is one key, so it cannot be registered twice. */
function keyFor(country, number, council) {
  return `${country}:${country === 'XX' ? `${bare(council)}:` : ''}${normal(country, number)}`;
}

/** The last digit of an NPI is a check digit (Luhn, after the prefix 80840). */
function npiValid(n) {
  if (!/^[12]\d{9}$/.test(n)) return false;
  const sum = [...`80840${n}`].reverse().reduce((total, c, i) => {
    const d = Number(c) * (i % 2 ? 2 : 1);
    return total + (d > 9 ? d - 9 : d);
  }, 0);
  return sum % 10 === 0;
}

const words = (name) => String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z\s'-]/g, ' ').split(/[\s'-]+/)
  .filter((w) => w.length > 1 && !['dr', 'prof', 'professor', 'md', 'mr', 'mrs', 'ms', 'jr', 'sr'].includes(w));

/** The first and the last name on the register are both in the name given here. */
function sameName(given, first, last) {
  const mine = new Set(words(given));
  const has = (part) => { const w = words(part); return w.length > 0 && w.every((x) => mine.has(x)); };
  return has(first) && has(last);
}

/** Only the number leaves this server. */
async function lookupNpi(number, name) {
  const res = await fetch(`${NPI_URL}?version=2.1&number=${number}`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`the register answered ${res.status}`);
  const body = await res.json();
  if (!Array.isArray(body.results)) throw new Error('the register sent an answer we could not read');
  const hit = body.results[0];
  if (!hit) return { result: 'not-found', says: 'No one has this number.' };
  if (hit.enumeration_type !== 'NPI-1') return { result: 'not-found', says: 'This number belongs to an organisation, not a person.' };

  const b = hit.basic || {};
  const found = {
    name: [b.first_name, b.middle_name, b.last_name].filter(Boolean).join(' '),
    credential: b.credential || null,
    specialties: [...new Set((hit.taxonomies || []).map((t) => t.desc).filter(Boolean))].slice(0, 6),
    licences: (hit.taxonomies || []).filter((t) => t.license).map((t) => `${t.state || '?'} ${t.license}`).slice(0, 10),
  };
  if (b.status !== 'A') return { result: 'inactive', says: 'The number is no longer active.', found };
  return sameName(name, b.first_name, b.last_name)
    ? { result: 'match', says: 'The number is active and the name is the same.', found }
    : { result: 'other-name', says: 'The number is active, but under another name.', found };
}

module.exports = {
  normal,
  keyFor,
  npiValid,
  sameName,

  /**
   * What can be found out without a person. Always answers, never throws:
   *   match | other-name | not-found | inactive   the register answered
   *   bad-number                                  not a number this register gives out
   *   by-hand                                     an admin has to open the register
   *   unavailable                                 the register did not answer; try again
   */
  async check({ country, number, name }) {
    const register = registerFor(country);
    const n = normal(country, number);
    const at = new Date().toISOString();
    if (!register) return { at, result: 'by-hand', says: 'We hold no register for this country.' };
    if (register.shape && !register.shape.test(n)) {
      return { at, result: 'bad-number', says: `Not how a ${register.label} looks (${register.example}).` };
    }
    if (register.check !== 'auto') return { at, result: 'by-hand', says: 'This register has to be opened by a person.' };
    if (!npiValid(n)) return { at, result: 'bad-number', says: 'The check digit is wrong, so it was mistyped or made up.' };
    try {
      return { at, ...(await lookupNpi(n, name)) };
    } catch (err) {
      return { at, result: 'unavailable', says: `The register could not be reached: ${err.name === 'TimeoutError' ? 'it took too long' : err.message}` };
    }
  },
};
