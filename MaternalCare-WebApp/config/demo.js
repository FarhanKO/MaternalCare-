/**
 * The invented accounts the seed scripts make, told apart by their address.
 * None of these domains takes mail, so nobody's real address is one.
 */
const DEMO_DOMAIN = /@(example\.com|stage\.demo|demo\.maternalcare\.app)$/i;

module.exports = { isDemo: (email) => DEMO_DOMAIN.test(String(email || '').trim()) };
