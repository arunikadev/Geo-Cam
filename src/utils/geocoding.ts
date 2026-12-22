import type { SearchLocationResult, StampLanguage } from '../types/stamp';
import { encodePlusCode, toShortPlusCode } from './openLocationCode';

export interface ReverseGeocodeResult {
  headline: string;
  addressLine: string;
  countryCode: string;
  plusCode: string;
}

/**
 * Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function dedupeParts(parts: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of parts) {
    const clean = raw?.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

interface NominatimAddress {
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  city_district?: string;
  village?: string;
  town?: string;
  city?: string;
  municipality?: string;
  county?: string;
  state?: string;
  region?: string;
  postcode?: string;
  country?: string;
  country_code?: string;
}

interface NominatimResponse {
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: NominatimAddress;
}

function parseNominatimToResult(
  data: NominatimResponse,
  lat: number,
  lng: number
): ReverseGeocodeResult {
  const addr = data.address ?? {};
  const fullPlusCode = encodePlusCode(lat, lng, 11);
  const shortCode = toShortPlusCode(fullPlusCode);

  const locality =
    addr.suburb ||
    addr.city_district ||
    addr.village ||
    addr.town ||
    addr.city ||
    addr.municipality ||
    addr.county;
  const state = addr.state || addr.region || addr.city;
  const country = addr.country || '';
  const postcode = addr.postcode || '';
  const countryCode = (addr.country_code || 'ID').toUpperCase();

  const headlineParts = dedupeParts([locality, state, country]);
  const headline =
    headlineParts.length > 0
      ? headlineParts.join(', ')
      : `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

  const stateWithPostcode = [state, postcode].filter(Boolean).join(' ').trim();
  const roadOrLocality = addr.road && addr.road !== locality ? `${addr.road}, ${locality ?? ''}`.replace(/,\s*$/, '') : locality;
  const addressParts = dedupeParts([
    shortCode,
    roadOrLocality,
    stateWithPostcode || state,
    country,
  ]);

  return {
    headline,
    addressLine: addressParts.join(', '),
    countryCode,
    plusCode: shortCode,
  };
}

interface BigDataCloudResponse {
  locality?: string;
  city?: string;
  principalSubdivision?: string;
  countryName?: string;
  countryCode?: string;
  postcode?: string;
}

async function reverseGeocodeBigDataCloud(
  lat: number,
  lng: number,
  lang: StampLanguage,
  signal?: AbortSignal
): Promise<ReverseGeocodeResult> {
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&localityLanguage=${lang}`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`BigDataCloud HTTP ${res.status}`);
  }
  const data = (await res.json()) as BigDataCloudResponse;
  const fullPlusCode = encodePlusCode(lat, lng, 11);
  const shortCode = toShortPlusCode(fullPlusCode);

  const locality = data.locality || data.city;
  const state = data.principalSubdivision || data.city;
  const country = data.countryName || '';
  const postcode = data.postcode || '';
  const countryCode = (data.countryCode || 'ID').toUpperCase();

  const headlineParts = dedupeParts([locality, state, country]);
  const stateWithPostcode = [state, postcode].filter(Boolean).join(' ').trim();
  const addressParts = dedupeParts([shortCode, locality, stateWithPostcode || state, country]);

  return {
    headline:
      headlineParts.length > 0
        ? headlineParts.join(', ')
        : `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    addressLine: addressParts.join(', '),
    countryCode,
    plusCode: shortCode,
  };
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  lang: StampLanguage,
  signal?: AbortSignal
): Promise<ReverseGeocodeResult> {
  const fullPlusCode = encodePlusCode(lat, lng, 11);
  const shortCode = toShortPlusCode(fullPlusCode);

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1&accept-language=${lang}`;
    const res = await fetch(url, {
      signal,
      headers: {
        Accept: 'application/json',
      },
    });
    if (res.ok) {
      const data = (await res.json()) as NominatimResponse;
      if (data && (data.address || data.display_name)) {
        return parseNominatimToResult(data, lat, lng);
      }
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  try {
    return await reverseGeocodeBigDataCloud(lat, lng, lang, signal);
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  // Offline / rate-limited graceful fallback
  return {
    headline: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    addressLine: `${shortCode}, Lat ${lat.toFixed(5)}, Long ${lng.toFixed(5)}`,
    countryCode: 'ID',
    plusCode: shortCode,
  };
}

export async function searchAddress(
  query: string,
  lang: StampLanguage,
  signal?: AbortSignal
): Promise<SearchLocationResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&accept-language=${lang}&q=${encodeURIComponent(trimmed)}`;
  const res = await fetch(url, {
    signal,
    headers: {
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Pencarian gagal (HTTP ${res.status})`);
  }

  const items = (await res.json()) as NominatimResponse[];
  return items
    .map((item) => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const parsed = parseNominatimToResult(item, lat, lng);
      return {
        displayName: item.display_name || parsed.headline,
        lat,
        lng,
        headline: parsed.headline,
        addressLine: parsed.addressLine,
        countryCode: parsed.countryCode,
      };
    })
    .filter((x): x is SearchLocationResult => x !== null);
}
