// Prayer times for the block's city, worked out on the device (nothing is fetched, so it also works offline).
// Method: Umm al-Qura (the official Saudi calendar): Fajr when the sun is 18.5° below the horizon, Dhuhr at solar noon,
// Asr when a shadow is as long as its object plus its noon shadow, Maghrib at sunset, Isha 90 minutes after Maghrib
// (120 minutes in Ramadan). Sun position: the standard low-precision formulas of the Astronomical Almanac,
// the same ones praytimes.org uses. Results are within about a minute of the printed Umm al-Qura calendar.
const rad = (d) => d * Math.PI / 180; const deg = (r) => r * 180 / Math.PI;
const fix = (a, n) => a - n * Math.floor(a / n);

export const JEDDAH = { name: 'جدة', lat: 21.5433, lng: 39.1728, tz: 3 };
export const NAMES = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
export const ORDER = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

/** Sun's declination (degrees) and equation of time (hours) at a Julian date. */
function sun(jd) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360); const q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * Math.sin(rad(g)) + 0.020 * Math.sin(rad(2 * g)), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = fix(deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15, 24);
  return { decl: deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L)))), eqt: q / 15 - RA };
}
const julian = (y, m, d) => { if (m <= 2) { y -= 1; m += 12; } const A = Math.floor(y / 100); const B = 2 - A + Math.floor(A / 4); return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5; };

/** True when the Gregorian day falls in Ramadan of the Umm al-Qura calendar (Isha is then 120 minutes after Maghrib). */
export function isRamadan(y, m, d) {
  try { return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d, 12))) === '9'; }
  catch { return false; }
}

/**
 * Times for one calendar day at a place, as minutes after local midnight (place.tz hours ahead of UTC),
 * rounded to the nearest minute: { fajr, sunrise, dhuhr, asr, maghrib, isha }.
 */
export function prayerTimes(y, m, d, place = JEDDAH) {
  const jd0 = julian(y, m, d) - place.lng / (15 * 24);
  const noon = (t) => fix(12 - sun(jd0 + t / 24).eqt, 24); // local mean time of solar noon
  // hours between solar noon and the moment the sun stands `angle` degrees above the horizon
  const arc = (angle, t) => { const dc = sun(jd0 + t / 24).decl; const x = (Math.sin(rad(angle)) - Math.sin(rad(dc)) * Math.sin(rad(place.lat))) / (Math.cos(rad(dc)) * Math.cos(rad(place.lat))); return deg(Math.acos(Math.max(-1, Math.min(1, x)))) / 15; };
  const asrAngle = (t) => deg(Math.atan(1 / (1 + Math.tan(rad(Math.abs(place.lat - sun(jd0 + t / 24).decl))))));
  let t = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, maghrib: 18 };
  for (let i = 0; i < 3; i++) { // each pass uses the sun's position at the time found by the pass before
    t = { fajr: noon(t.fajr) - arc(-18.5, t.fajr), sunrise: noon(t.sunrise) - arc(-0.833, t.sunrise), dhuhr: noon(t.dhuhr),
      asr: noon(t.asr) + arc(asrAngle(t.asr), t.asr), maghrib: noon(t.maghrib) + arc(-0.833, t.maghrib) };
  }
  const shift = place.tz - place.lng / 15; // local mean time -> clock time
  const out = {}; for (const k of Object.keys(t)) out[k] = Math.round((t[k] + shift) * 60);
  out.isha = out.maghrib + (isRamadan(y, m, d) ? 120 : 90);
  return out;
}

/** "05:31" style minutes -> "5:31" (12-hour clock, as the calendar is read out; no am/pm needed for prayer names). */
export const clock = (min) => { const h = Math.floor(fix(min, 1440) / 60); return `${((h + 11) % 12) + 1}:${String(fix(min, 1440) % 60).padStart(2, '0')}`; };

/** The date and minutes-after-midnight right now at the place, whatever the device's own time zone is. */
export function nowAt(place = JEDDAH, at = new Date()) {
  const p = new Date(at.getTime() + place.tz * 3600000);
  return { y: p.getUTCFullYear(), m: p.getUTCMonth() + 1, d: p.getUTCDate(), min: p.getUTCHours() * 60 + p.getUTCMinutes() };
}
