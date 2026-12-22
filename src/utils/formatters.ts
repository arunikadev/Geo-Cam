import type { StampLanguage } from '../types/stamp';

const DAYS_EN = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const DAYS_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Returns the device's east-positive UTC offset in minutes (e.g. +480 for WITA / GMT +08:00).
 */
export function getDeviceTimezoneOffsetMinutes(date = new Date()): number {
  return -date.getTimezoneOffset();
}

/**
 * Formats an east-positive offset in minutes as "GMT +08:00" or "GMT -05:00".
 */
export function formatGmtOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(Math.round(offsetMinutes));
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return `GMT ${sign}${pad2(hours)}:${pad2(mins)}`;
}

/**
 * Formats timestamp using an explicit east-positive timezone offset so output is deterministic.
 * EN: "Wednesday, 16/12/2026 02:26 PM GMT +08:00"
 * ID: "Rabu, 16/12/2026 14:26 GMT +08:00"
 */
export function formatStampDate(
  date: Date,
  tzOffsetMinutes: number,
  language: StampLanguage
): string {
  const shifted = new Date(date.getTime() + tzOffsetMinutes * 60_000);
  const dayIndex = shifted.getUTCDay();
  const dd = pad2(shifted.getUTCDate());
  const mm = pad2(shifted.getUTCMonth() + 1);
  const yyyy = shifted.getUTCFullYear();
  const hours24 = shifted.getUTCHours();
  const minutes = pad2(shifted.getUTCMinutes());
  const gmt = formatGmtOffset(tzOffsetMinutes);

  if (language === 'id') {
    const dayName = DAYS_ID[dayIndex];
    return `${dayName}, ${dd}/${mm}/${yyyy} ${pad2(hours24)}:${minutes} ${gmt}`;
  }

  const dayName = DAYS_EN[dayIndex];
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${dayName}, ${dd}/${mm}/${yyyy} ${pad2(hours12)}:${minutes} ${period} ${gmt}`;
}

/**
 * Formats coordinates matching reference style: "Lat -5.132672° Long 119.486726°"
 */
export function formatCoordinates(lat: number, lng: number): string {
  return `Lat ${lat.toFixed(6)}° Long ${lng.toFixed(6)}°`;
}

/**
 * Converts a Date + explicit east-positive tzOffsetMinutes into "YYYY-MM-DDTHH:mm" for datetime-local inputs.
 */
export function toDateTimeLocalValue(date: Date, tzOffsetMinutes: number): string {
  const shifted = new Date(date.getTime() + tzOffsetMinutes * 60_000);
  const yyyy = shifted.getUTCFullYear();
  const mm = pad2(shifted.getUTCMonth() + 1);
  const dd = pad2(shifted.getUTCDate());
  const hh = pad2(shifted.getUTCHours());
  const min = pad2(shifted.getUTCMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Parses a "YYYY-MM-DDTHH:mm" string interpreted in the specified east-positive tzOffsetMinutes.
 */
export function fromDateTimeLocalValue(value: string, tzOffsetMinutes: number): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [, y, m, d, h, min] = match;
  const utcMs = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(h), Number(min), 0, 0);
  return new Date(utcMs - tzOffsetMinutes * 60_000);
}

/**
 * Builds a clean JPG filename like "GPSMapCam_20261216_142600.jpg".
 */
export function buildPhotoFilename(date: Date, tzOffsetMinutes = getDeviceTimezoneOffsetMinutes(date)): string {
  const shifted = new Date(date.getTime() + tzOffsetMinutes * 60_000);
  const yyyy = shifted.getUTCFullYear();
  const mm = pad2(shifted.getUTCMonth() + 1);
  const dd = pad2(shifted.getUTCDate());
  const hh = pad2(shifted.getUTCHours());
  const min = pad2(shifted.getUTCMinutes());
  const ss = pad2(shifted.getUTCSeconds());
  return `GPSMapCam_${yyyy}${mm}${dd}_${hh}${min}${ss}.jpg`;
}

export const COMMON_TIMEZONES = [
  { label: 'WIB (GMT +07:00)', offsetMinutes: 420 },
  { label: 'WITA (GMT +08:00)', offsetMinutes: 480 },
  { label: 'WIT (GMT +09:00)', offsetMinutes: 540 },
  { label: 'UTC (GMT +00:00)', offsetMinutes: 0 },
];
