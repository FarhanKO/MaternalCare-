/**
 * What doctors like this one charge, for the small line under the two charges.
 * A new doctor has nothing else to go by, and a guess is wrong either way.
 *
 * The answer is what most of them charge: the middle 60%, so one very cheap and
 * one very dear doctor do not stretch it. Only doctors who set their own price
 * count; ours, worked out for the rest, would only be quoted back as if doctors
 * had chosen it.
 *
 * "Like this one" starts narrow (country, years, length) and widens until
 * there are enough of them. It never leaves the specialty: a dietitian's price
 * says nothing about an obstetrician's.
 */
const db = require('../config/db');
const doctorModel = require('./doctorModel');

/** Fewer than this is a few people's prices, not what most charge. */
const ENOUGH = 5;
const YEARS_NEAR = 5;

const PEERS = `
  SELECT d.years, d.license_country AS country,
         d.visit_fee_bdt, d.visit_minutes, d.chat_fee_bdt, d.chat_days
    FROM doctors d
    LEFT JOIN users u ON u.id = d.user_id
   WHERE d.specialty = $1 AND d.verified_at IS NOT NULL AND u.suspended_at IS NULL
     AND d.visit_fee_bdt IS NOT NULL AND d.chat_fee_bdt IS NOT NULL
     AND ($2::int IS NULL OR d.user_id IS DISTINCT FROM $2)`;

/** The value a share `q` of the way up a sorted list; always a price somebody charges. */
const at = (sorted, q) => sorted[Math.round((sorted.length - 1) * q)];

function guide(peers, { country, years, time }, k) {
  const sameTime = (p) => p[k.time] === time;
  const circles = [
    { who: 'like-you', in: (p) => sameTime(p) && p.country === country && Math.abs(p.years - years) <= YEARS_NEAR },
    { who: 'specialty', in: (p) => sameTime(p) && p.country === country },
    { who: 'specialty', in: sameTime },
    { who: 'specialty', anyTime: true, in: () => true },
  ];
  for (const circle of circles) {
    const group = peers.filter(circle.in);
    if (group.length < ENOUGH) continue;
    const prices = group.map((p) => p[k.fee]).sort((a, b) => a - b);
    return {
      who: circle.who,
      anyTime: Boolean(circle.anyTime),
      doctors: group.length,
      usual: { low: at(prices, 0.2), high: at(prices, 0.8) },
    };
  }
  return null;
}

module.exports = {
  /** `asking` is the user id of a doctor looking at their own charges: they are not their own peer. */
  async forDoctor({ specialty, country, years, minutes, days, asking = null }) {
    const [peers, me] = await Promise.all([
      db.sql(PEERS, [specialty, asking]),
      asking && db.one(
        `SELECT ARRAY(SELECT g.level FROM doctor_degrees g WHERE g.doctor_id = d.id AND g.status = 'confirmed') AS levels
           FROM doctors d WHERE d.user_id = $1`, [asking]),
    ]);
    // for when too few have set a price: what we would have worked out
    const start = doctorModel.startingFees({ years, levels: me?.levels || [] });
    return {
      visit: { start: start.visit, peers: guide(peers, { country, years, time: minutes }, { fee: 'visit_fee_bdt', time: 'visit_minutes' }) },
      chat: { start: start.chat, peers: guide(peers, { country, years, time: days }, { fee: 'chat_fee_bdt', time: 'chat_days' }) },
    };
  },
};
