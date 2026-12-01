import * as THREE from 'three';
import * as SunCalc from 'suncalc';

const DEG2RAD = Math.PI / 180;
const IST_OFFSET_MS = 5.5 * 3600000;
const BENGALURU_LAT = 12.9716;
const BENGALURU_LNG = 77.5946;

export const DATE_PRESETS = [
  { id: 'today', label: 'Dec 1', dateStr: '2026-12-01', title: 'Winter Clear Morning (Dec 1)' },
  { id: 'equinox', label: 'Equinox', dateStr: '2026-03-20', title: 'Vernal Equinox (Mar 20)' },
  { id: 'summer_solstice', label: 'Jun 21', dateStr: '2026-06-21', title: 'Summer Solstice (Jun 21)' },
  { id: 'winter_solstice', label: 'Dec 21', dateStr: '2026-12-21', title: 'Winter Solstice (Dec 21)' }
];

export const TIME_PRESETS = [
  { id: 'sunrise', label: 'Sunrise', hours: 6.45, group: 'day', solarEvent: 'sunrise' },
  { id: 'late_morning', label: 'Morning', hours: 9.5, group: 'day' },
  { id: 'noon', label: 'Solar Noon', hours: 12.15, group: 'day', solarEvent: 'solarNoon' },
  { id: 'afternoon', label: 'Afternoon', hours: 15.25, group: 'day' },
  { id: 'golden_hour', label: 'Golden Hr', hours: 17.35, group: 'evening', solarEvent: 'goldenHour' },
  { id: 'sunset', label: 'Sunset', hours: 17.85, group: 'evening', solarEvent: 'sunset' },
  { id: 'blue_hour', label: 'Blue Hour', hours: 18.45, group: 'night', solarEvent: 'dusk' },
  { id: 'night', label: 'Night', hours: 21.5, group: 'night' }
];

/**
 * Converts a YYYY-MM-DD calendar date and fractional IST hours [0, 24)
 * into a UTC Date object anchored strictly to Asia/Kolkata (UTC+05:30).
 */
export function toISTEpochDate(dateStr = '2026-12-01', timeHours = 9.5) {
  const parts = String(dateStr).split('-').map(Number);
  const yr = parts[0] || 2026;
  const mo = parts[1] || 12;
  const dy = parts[2] || 1;
  const wrappedHours = ((timeHours % 24) + 24) % 24;
  const msWithinDay = Math.round(wrappedHours * 3600000);
  const istMidnightUtcMs = Date.UTC(yr, mo - 1, dy, 0, 0, 0, 0) - IST_OFFSET_MS;
  return new Date(istMidnightUtcMs + msWithinDay);
}

/**
 * Formats a Date into IST HH:MM string and fractional hours [0, 24).
 */
export function dateToISTClock(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return { clock: '--:--', hours: null };
  }
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  const hh = shifted.getUTCHours();
  const mm = shifted.getUTCMinutes();
  const ss = shifted.getUTCSeconds();
  return {
    clock: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
    hours: hh + mm / 60 + ss / 3600
  };
}

/**
 * Converts North-clockwise azimuth (deg: 0=N, 90=E, 180=S, 270=W) and altitude (deg)
 * into Three.js world unit direction matching the architectural PDF compass:
 * +X = North, -X = South, +Z = East, -Z = West, +Y = Up.
 */
export function azAltToWorldDir(azDeg, altDeg) {
  const altRad = altDeg * DEG2RAD;
  const azRad = azDeg * DEG2RAD;
  const cosAlt = Math.cos(altRad);
  return new THREE.Vector3(
    cosAlt * Math.cos(azRad),
    Math.sin(altRad),
    cosAlt * Math.sin(azRad)
  ).normalize();
}

export function azimuthToCompass(azDeg) {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const norm = ((azDeg % 360) + 360) % 360;
  return dirs[Math.round(norm / 22.5) % 16];
}

export function describeMoonPhase(phase) {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.04 || p >= 0.96) return 'New Moon';
  if (p < 0.22) return 'Waxing Crescent';
  if (p < 0.28) return 'First Quarter';
  if (p < 0.46) return 'Waxing Gibbous';
  if (p < 0.54) return 'Full Moon';
  if (p < 0.72) return 'Waning Gibbous';
  if (p < 0.78) return 'Last Quarter';
  return 'Waning Crescent';
}

/**
 * Ephemeris calculator wrapping `suncalc@2.1.4` calibrated for Bengaluru, India
 * (12.9716 N, 77.5946 E, Asia/Kolkata UTC+05:30).
 * Scene axes match PDF compass strictly: +X = North, -X = South, +Z = East, -Z = West.
 */
export class SolarLunarCalculator {
  constructor({
    latitude = BENGALURU_LAT,
    longitude = BENGALURU_LNG,
    dateStr = '2026-12-01'
  } = {}) {
    this.latitude = latitude;
    this.longitude = longitude;
    this.dateStr = dateStr;
  }

  setDate(dateStr) {
    if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      this.dateStr = dateStr;
    }
  }

  getDayEvents(dateStr = this.dateStr) {
    const noonUtc = toISTEpochDate(dateStr, 12.0);
    const midnightUtc = toISTEpochDate(dateStr, 0.0);
    const sunTimes = SunCalc.getTimes(noonUtc, this.latitude, this.longitude);
    const moonTimes = SunCalc.getMoonTimes(midnightUtc, this.latitude, this.longitude, 330);

    const sr = dateToISTClock(sunTimes.sunrise);
    const sn = dateToISTClock(sunTimes.solarNoon);
    const ss = dateToISTClock(sunTimes.sunset);
    const gh = dateToISTClock(sunTimes.goldenHour);
    const dusk = dateToISTClock(sunTimes.dusk);
    const dawn = dateToISTClock(sunTimes.dawn);
    const mr = dateToISTClock(moonTimes.rise);
    const ms = dateToISTClock(moonTimes.set);

    return {
      dateStr,
      sunrise: sr,
      solarNoon: sn,
      sunset: ss,
      goldenHour: gh,
      dusk,
      dawn,
      moonrise: mr,
      moonset: ms
    };
  }

  /**
   * Computes Sun & Moon world direction vectors, altitude/azimuth (deg),
   * lunar illuminated fraction/phase/limb angle, and daily solar/lunar event times.
   */
  compute(timeHours, dateStr = this.dateStr) {
    const wrappedHours = ((timeHours % 24) + 24) % 24;
    const utcDate = toISTEpochDate(dateStr, wrappedHours);

    const sunPos = SunCalc.getPosition(utcDate, this.latitude, this.longitude);
    const moonPos = SunCalc.getMoonPosition(utcDate, this.latitude, this.longitude);
    const moonIllum = SunCalc.getMoonIllumination(utcDate);

    // suncalc v2.1+ returns both azimuth (North-clockwise deg) and altitude (deg) directly
    const sunAltDeg = sunPos.altitude;
    const sunAzDeg = ((sunPos.azimuth % 360) + 360) % 360;
    const sunDir = azAltToWorldDir(sunAzDeg, sunAltDeg);

    const moonAltDeg = moonPos.altitude;
    const moonAzDeg = ((moonPos.azimuth % 360) + 360) % 360;
    const moonDir = azAltToWorldDir(moonAzDeg, moonAltDeg);

    const events = this.getDayEvents(dateStr);

    return {
      dateStr,
      timeHours: wrappedHours,
      sunDir,
      sunAltDeg,
      sunAzDeg,
      sunCompass: azimuthToCompass(sunAzDeg),
      moonDir,
      moonAltDeg,
      moonAzDeg,
      moonCompass: azimuthToCompass(moonAzDeg),
      moonPhase: moonIllum.phase,
      moonFraction: moonIllum.fraction,
      moonPhaseName: describeMoonPhase(moonIllum.phase),
      moonWaxing: moonIllum.waxing,
      moonParallacticAngle: moonPos.parallacticAngle,
      events
    };
  }
}
