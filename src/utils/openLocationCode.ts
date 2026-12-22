/**
 * Pure TypeScript implementation of Google's Open Location Code (Plus Codes) encoder.
 * Reference: https://github.com/google/open-location-code
 */

const CODE_ALPHABET = '23456789CFGHJMPQRVWX';
const SEPARATOR = '+';
const SEPARATOR_POSITION = 8;
const PADDING_CHARACTER = '0';
const PAIR_CODE_LENGTH = 10;
const ENCODING_BASE = 20;
const LATITUDE_MAX = 90;
const LONGITUDE_MAX = 180;
const GRID_COLUMNS = 4;
const GRID_ROWS = 5;
const FINAL_LAT_PRECISION = 8000 * Math.pow(GRID_ROWS, 5); // 25,000,000
const FINAL_LNG_PRECISION = 8000 * Math.pow(GRID_COLUMNS, 5); // 8,192,000

function clipLatitude(latitude: number): number {
  return Math.min(LATITUDE_MAX, Math.max(-LATITUDE_MAX, latitude));
}

function normalizeLongitude(longitude: number): number {
  let lng = longitude;
  while (lng < -LONGITUDE_MAX) {
    lng += 360;
  }
  while (lng >= LONGITUDE_MAX) {
    lng -= 360;
  }
  return lng;
}

function computeLatitudePrecision(codeLength: number): number {
  if (codeLength <= PAIR_CODE_LENGTH) {
    return Math.pow(ENCODING_BASE, Math.floor(codeLength / -2 + 2));
  }
  return Math.pow(ENCODING_BASE, -3) / Math.pow(GRID_ROWS, codeLength - PAIR_CODE_LENGTH);
}

/**
 * Encodes latitude and longitude into a full Open Location Code (Plus Code).
 * Default length 11 matches Google Maps / GPS Map Camera precision (e.g. 6P6XVF8P+WMQ).
 */
export function encodePlusCode(
  latitude: number,
  longitude: number,
  codeLength = 11
): string {
  const safeLength = Math.min(15, Math.max(2, codeLength));
  let lat = clipLatitude(latitude);
  const lng = normalizeLongitude(longitude);

  // Latitude 90 needs to be adjusted slightly below 90 to fall inside the top cell
  if (lat === LATITUDE_MAX) {
    lat -= computeLatitudePrecision(safeLength);
  }

  // Convert to integer grid units matching official integer algorithm
  let latVal = Math.floor(Math.round((lat + LATITUDE_MAX) * FINAL_LAT_PRECISION * 10) / 10);
  let lngVal = Math.floor(Math.round((lng + LONGITUDE_MAX) * FINAL_LNG_PRECISION * 10) / 10);

  let code = '';

  // Compute grid part (characters 11..15)
  if (safeLength > PAIR_CODE_LENGTH) {
    for (let i = 0; i < 5; i++) {
      const latDigit = latVal % GRID_ROWS;
      const lngDigit = lngVal % GRID_COLUMNS;
      const ndx = latDigit * GRID_COLUMNS + lngDigit;
      code = CODE_ALPHABET.charAt(ndx) + code;
      latVal = Math.floor(latVal / GRID_ROWS);
      lngVal = Math.floor(lngVal / GRID_COLUMNS);
    }
  } else {
    latVal = Math.floor(latVal / Math.pow(GRID_ROWS, 5));
    lngVal = Math.floor(lngVal / Math.pow(GRID_COLUMNS, 5));
  }

  // Compute pair part (characters 1..10)
  for (let i = 0; i < PAIR_CODE_LENGTH / 2; i++) {
    code = CODE_ALPHABET.charAt(lngVal % ENCODING_BASE) + code;
    code = CODE_ALPHABET.charAt(latVal % ENCODING_BASE) + code;
    latVal = Math.floor(latVal / ENCODING_BASE);
    lngVal = Math.floor(lngVal / ENCODING_BASE);
  }

  // Insert separator at index 8
  code = code.slice(0, SEPARATOR_POSITION) + SEPARATOR + code.slice(SEPARATOR_POSITION);

  if (safeLength >= SEPARATOR_POSITION) {
    return code.slice(0, safeLength + 1);
  }

  return (
    code.slice(0, safeLength) +
    PADDING_CHARACTER.repeat(SEPARATOR_POSITION - safeLength) +
    SEPARATOR
  );
}

/**
 * Strips the 4-character area prefix from a full Plus Code when paired with a locality name
 * (e.g. "6P6XVF8P+WPJ" -> "VF8P+WPJ"), matching Google Maps and GPS Map Camera style.
 */
export function toShortPlusCode(fullCode: string): string {
  const clean = fullCode.trim().toUpperCase();
  if (clean.length >= 10 && clean.indexOf(SEPARATOR) === SEPARATOR_POSITION) {
    return clean.slice(4);
  }
  return clean;
}
