/**
 * Current weather where she is, for the appreciation messages ("a hot day —
 * keep water close").
 *
 * Only coordinates rounded to one decimal place (about 11 km) leave the
 * server, sent to Open-Meteo, which needs no key and no account. Nothing
 * that identifies her goes with them. Results are cached per rounded spot
 * for 30 minutes.
 */
const CACHE_MS = 30 * 60 * 1000;
const TIMEOUT_MS = 6000;
const cache = new Map();

/** WMO weather codes, grouped into what the messages speak to. */
function sky(code) {
  if (code >= 95) return 'storm';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 1 && code <= 3) return 'cloudy';
  return 'clear';
}

/** One word for how the day feels, hottest/wettest first. */
function condition({ tempC, feelsC, humidity, code }) {
  const s = sky(code);
  if (s === 'storm') return 'storm';
  if (s === 'rain') return 'rain';
  if (feelsC >= 35 || tempC >= 33) return 'hot';
  if (humidity >= 85 && tempC >= 28) return 'humid';
  if (tempC <= 15) return 'cold';
  if (s === 'fog') return 'fog';
  return s;
}

const round1 = (n) => Math.round(n * 10) / 10;

async function current(lat, lng) {
  const la = round1(lat);
  const lo = round1(lng);
  const key = `${la},${lo}`;
  const saved = cache.get(key);
  if (saved && saved.until > Date.now()) return saved.value;

  const params = new URLSearchParams({
    latitude: String(la),
    longitude: String(lo),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day',
    timezone: 'auto',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Weather provider returned ${res.status}`);
  const c = (await res.json()).current ?? {};
  const reading = {
    tempC: Number(c.temperature_2m),
    feelsC: Number(c.apparent_temperature ?? c.temperature_2m),
    humidity: Number(c.relative_humidity_2m),
    code: Number(c.weather_code),
  };
  if (!Number.isFinite(reading.tempC)) throw new Error('Weather provider sent no temperature');
  const value = {
    tempC: Math.round(reading.tempC),
    feelsC: Math.round(reading.feelsC),
    humidity: Number.isFinite(reading.humidity) ? Math.round(reading.humidity) : null,
    condition: condition(reading),
    isDay: c.is_day !== 0,
    updatedAt: new Date().toISOString(),
  };
  cache.set(key, { value, until: Date.now() + CACHE_MS });
  if (cache.size > 256) cache.delete(cache.keys().next().value);
  return value;
}

module.exports = { current, condition };
