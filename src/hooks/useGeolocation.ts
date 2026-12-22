import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocationData, StampLanguage } from '../types/stamp';
import { encodePlusCode, toShortPlusCode } from '../utils/openLocationCode';
import { haversineDistanceMeters, reverseGeocode } from '../utils/geocoding';

export type GpsStatus = 'locating' | 'locked' | 'manual' | 'error';

const DEFAULT_FALLBACK_LAT = -6.175392;
const DEFAULT_FALLBACK_LNG = 106.827153;

function createInitialLocation(): LocationData {
  const shortCode = toShortPlusCode(
    encodePlusCode(DEFAULT_FALLBACK_LAT, DEFAULT_FALLBACK_LNG, 11)
  );
  return {
    lat: DEFAULT_FALLBACK_LAT,
    lng: DEFAULT_FALLBACK_LNG,
    accuracy: null,
    heading: null,
    headline: 'Mencari lokasi GPS...',
    addressLine: 'Aktifkan izin lokasi atau ketuk stamp untuk atur lokasi manual',
    countryCode: 'ID',
    plusCode: shortCode,
    source: 'default',
  };
}

interface UseGeolocationResult {
  location: LocationData;
  gpsStatus: GpsStatus;
  gpsError: string | null;
  isGeocoding: boolean;
  isManualLocation: boolean;
  applyManualLocation: (next: LocationData) => void;
  resetToLiveGps: () => void;
  refreshGps: () => void;
}

interface DeviceOrientationEventWithWebkit extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

export function useGeolocation(language: StampLanguage): UseGeolocationResult {
  const [location, setLocation] = useState<LocationData>(createInitialLocation);
  const [isManualLocation, setIsManualLocation] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>('locating');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [isGeocoding, setIsGeocoding] = useState(false);

  const isManualRef = useRef(isManualLocation);
  isManualRef.current = isManualLocation;

  const languageRef = useRef(language);
  languageRef.current = language;

  const lastGeocodedRef = useRef<{ lat: number; lng: number; lang: StampLanguage } | null>(null);
  const lastLiveCoordsRef = useRef<{ lat: number; lng: number; accuracy: number | null } | null>(null);
  const geocodeAbortRef = useRef<AbortController | null>(null);
  const headingRef = useRef<number | null>(null);

  const runReverseGeocode = useCallback(
    async (lat: number, lng: number, lang: StampLanguage, force = false) => {
      const prev = lastGeocodedRef.current;
      if (
        !force &&
        prev &&
        prev.lang === lang &&
        haversineDistanceMeters(prev.lat, prev.lng, lat, lng) < 20
      ) {
        return;
      }

      if (geocodeAbortRef.current) {
        geocodeAbortRef.current.abort();
      }
      const controller = new AbortController();
      geocodeAbortRef.current = controller;
      setIsGeocoding(true);

      try {
        const result = await reverseGeocode(lat, lng, lang, controller.signal);
        if (controller.signal.aborted) return;
        lastGeocodedRef.current = { lat, lng, lang };

        setLocation((current) => {
          if (isManualRef.current) return current;
          return {
            ...current,
            lat,
            lng,
            headline: result.headline,
            addressLine: result.addressLine,
            countryCode: result.countryCode,
            plusCode: result.plusCode,
            source: 'gps',
          };
        });
      } catch {
        // Ignore abort errors; fallback already returned inside reverseGeocode
      } finally {
        if (!controller.signal.aborted) {
          setIsGeocoding(false);
        }
      }
    },
    []
  );

  const handlePositionSuccess = useCallback(
    (pos: GeolocationPosition) => {
      const { latitude, longitude, accuracy, heading } = pos.coords;
      const computedHeading =
        typeof heading === 'number' && !Number.isNaN(heading)
          ? heading
          : headingRef.current;

      lastLiveCoordsRef.current = {
        lat: latitude,
        lng: longitude,
        accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
      };

      if (isManualRef.current) return;

      const shortCode = toShortPlusCode(encodePlusCode(latitude, longitude, 11));
      setGpsStatus('locked');
      setGpsError(null);

      setLocation((prev) => ({
        ...prev,
        lat: latitude,
        lng: longitude,
        accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
        heading: computedHeading,
        plusCode: shortCode,
        source: 'gps',
      }));

      void runReverseGeocode(latitude, longitude, languageRef.current);
    },
    [runReverseGeocode]
  );

  const handlePositionError = useCallback((err: GeolocationPositionError) => {
    if (isManualRef.current) return;

    let msg = 'Lokasi GPS belum dapat ditemukan. Ketuk untuk memilih lokasi di peta.';
    if (err.code === err.PERMISSION_DENIED) {
      msg = 'Izin lokasi ditolak. Aktifkan lokasi di browser atau pilih titik manual di peta.';
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      msg = 'Sinyal GPS tidak tersedia saat ini. Anda bisa memilih titik lokasi manual.';
    } else if (err.code === err.TIMEOUT) {
      msg = 'Waktu pencarian GPS habis. Ketuk muat ulang atau atur lokasi manual.';
    }

    setGpsStatus('error');
    setGpsError(msg);
    setLocation((prev) => {
      if (prev.source !== 'default') return prev;
      return {
        ...prev,
        headline: 'Lokasi GPS belum aktif',
        addressLine: 'Ketuk stamp ini untuk memilih titik lokasi di peta',
      };
    });
  }, []);

  // Watch live geolocation
  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setGpsStatus('error');
      setGpsError('Browser tidak mendukung GPS. Silakan pilih lokasi manual di peta.');
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      handlePositionSuccess,
      handlePositionError,
      {
        enableHighAccuracy: true,
        maximumAge: 10_000,
        timeout: 15_000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
      if (geocodeAbortRef.current) {
        geocodeAbortRef.current.abort();
      }
    };
  }, [handlePositionError, handlePositionSuccess]);

  // Listen for live compass orientation (non-blocking)
  useEffect(() => {
    const onOrientation = (event: DeviceOrientationEvent) => {
      const webkitEvent = event as DeviceOrientationEventWithWebkit;
      let deg: number | null = null;
      if (typeof webkitEvent.webkitCompassHeading === 'number' && !Number.isNaN(webkitEvent.webkitCompassHeading)) {
        deg = webkitEvent.webkitCompassHeading;
      } else if (event.absolute && typeof event.alpha === 'number') {
        deg = (360 - event.alpha) % 360;
      }
      if (deg === null) return;

      const rounded = Math.round(deg);
      if (headingRef.current !== null && Math.abs(headingRef.current - rounded) < 6) {
        return;
      }
      headingRef.current = rounded;
      setLocation((prev) => ({ ...prev, heading: rounded }));
    };

    window.addEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
    window.addEventListener('deviceorientation', onOrientation, true);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
      window.removeEventListener('deviceorientation', onOrientation, true);
    };
  }, []);

  // Re-geocode when language changes (only if on live GPS)
  useEffect(() => {
    if (isManualLocation) return;
    if (lastLiveCoordsRef.current) {
      void runReverseGeocode(
        lastLiveCoordsRef.current.lat,
        lastLiveCoordsRef.current.lng,
        language,
        true
      );
    }
  }, [isManualLocation, language, runReverseGeocode]);

  const applyManualLocation = useCallback((next: LocationData) => {
    setIsManualLocation(true);
    setGpsStatus('manual');
    setGpsError(null);
    setLocation({ ...next, source: 'manual' });
  }, []);

  const refreshGps = useCallback(() => {
    if (!('geolocation' in navigator)) return;
    if (!isManualRef.current) {
      setGpsStatus('locating');
    }
    navigator.geolocation.getCurrentPosition(handlePositionSuccess, handlePositionError, {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 12_000,
    });
  }, [handlePositionError, handlePositionSuccess]);

  const resetToLiveGps = useCallback(() => {
    setIsManualLocation(false);
    isManualRef.current = false;
    setGpsError(null);
    if (lastLiveCoordsRef.current) {
      const { lat, lng, accuracy } = lastLiveCoordsRef.current;
      const shortCode = toShortPlusCode(encodePlusCode(lat, lng, 11));
      setGpsStatus('locked');
      setLocation((prev) => ({
        ...prev,
        lat,
        lng,
        accuracy,
        plusCode: shortCode,
        source: 'gps',
      }));
      void runReverseGeocode(lat, lng, languageRef.current, true);
    } else {
      setGpsStatus('locating');
      refreshGps();
    }
  }, [refreshGps, runReverseGeocode]);

  return {
    location,
    gpsStatus,
    gpsError,
    isGeocoding,
    isManualLocation,
    applyManualLocation,
    resetToLiveGps,
    refreshGps,
  };
}
