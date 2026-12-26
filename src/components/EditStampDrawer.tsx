import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Clock,
  Crosshair,
  Layers,
  Lock,
  MapPin,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { LocationData, SearchLocationResult, StampConfig, StampLanguage } from '../types/stamp';
import { encodePlusCode, toShortPlusCode } from '../utils/openLocationCode';
import { reverseGeocode, searchAddress } from '../utils/geocoding';
import {
  COMMON_TIMEZONES,
  formatGmtOffset,
  fromDateTimeLocalValue,
  getDeviceTimezoneOffsetMinutes,
  toDateTimeLocalValue,
} from '../utils/formatters';

interface EditStampDrawerProps {
  open: boolean;
  config: StampConfig;
  allowResetLiveGps?: boolean;
  onClose: () => void;
  onApply: (next: {
    location: LocationData;
    isManualLocation: boolean;
    timestamp: Date;
    timezoneOffsetMinutes: number;
    isManualTime: boolean;
    badgeText: string;
    noteText: string;
    language: StampLanguage;
  }) => void;
  onResetToLiveGps?: () => void;
  onLogout?: () => void;
}

type DrawerTab = 'location' | 'time_text';
type MapLayerType = 'satellite' | 'street';

const ESRI_SATELLITE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const OSM_STREET_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function createRedPinIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [30, 40],
    iconAnchor: [15, 40],
    html: `<svg width="30" height="40" viewBox="0 0 30 40" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M15 2C8.373 2 3 7.373 3 14c0 9.4 12 24 12 24s12-14.6 12-24C27 7.373 21.627 2 15 2z" fill="#ea4335" stroke="#991b1b" stroke-width="2"/>
      <circle cx="15" cy="14" r="4.5" fill="#7f1d1d"/>
    </svg>`,
  });
}

export function EditStampDrawer({
  open,
  config,
  allowResetLiveGps = true,
  onClose,
  onApply,
  onResetToLiveGps,
  onLogout,
}: EditStampDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('location');
  const [mapLayer, setMapLayer] = useState<MapLayerType>('satellite');

  // Local draft state so user can tweak freely before clicking Simpan
  const [latInput, setLatInput] = useState(config.location.lat.toFixed(6));
  const [lngInput, setLngInput] = useState(config.location.lng.toFixed(6));
  const [headline, setHeadline] = useState(config.location.headline);
  const [addressLine, setAddressLine] = useState(config.location.addressLine);
  const [countryCode, setCountryCode] = useState(config.location.countryCode);
  const [plusCode, setPlusCode] = useState(config.location.plusCode);
  const [locationTouched, setLocationTouched] = useState(config.isManualLocation);

  const [isManualTime, setIsManualTime] = useState(config.isManualTime);
  const [tzOffsetMinutes, setTzOffsetMinutes] = useState(config.timezoneOffsetMinutes);
  const [dateTimeLocal, setDateTimeLocal] = useState(() =>
    toDateTimeLocalValue(config.timestamp, config.timezoneOffsetMinutes)
  );
  const [badgeText, setBadgeText] = useState(config.badgeText);
  const [noteText, setNoteText] = useState(config.noteText);
  const [language, setLanguage] = useState<StampLanguage>(config.language);

  // Search & geocoding feedback states
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchLocationResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isLookingUpPin, setIsLookingUpPin] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const lookupAbortRef = useRef<AbortController | null>(null);
  const wasOpenRef = useRef(false);

  // Sync draft state only on the false -> true transition of `open` so the 1-second live clock does not wipe typed inputs
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setLatInput(config.location.lat.toFixed(6));
    setLngInput(config.location.lng.toFixed(6));
    setHeadline(config.location.headline);
    setAddressLine(config.location.addressLine);
    setCountryCode(config.location.countryCode);
    setPlusCode(config.location.plusCode);
    setLocationTouched(config.isManualLocation);
    setIsManualTime(config.isManualTime);
    setTzOffsetMinutes(config.timezoneOffsetMinutes);
    setDateTimeLocal(toDateTimeLocalValue(config.timestamp, config.timezoneOffsetMinutes));
    setBadgeText(config.badgeText);
    setNoteText(config.noteText);
    setLanguage(config.language);
    setSearchResults([]);
    setSearchError(null);
  }, [open, config]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handlePinMoved = async (newLat: number, newLng: number, langForLookup: StampLanguage) => {
    const shortCode = toShortPlusCode(encodePlusCode(newLat, newLng, 11));
    setLatInput(newLat.toFixed(6));
    setLngInput(newLng.toFixed(6));
    setPlusCode(shortCode);
    setLocationTouched(true);

    if (lookupAbortRef.current) {
      lookupAbortRef.current.abort();
    }
    const controller = new AbortController();
    lookupAbortRef.current = controller;
    setIsLookingUpPin(true);

    try {
      const geo = await reverseGeocode(newLat, newLng, langForLookup, controller.signal);
      if (controller.signal.aborted) return;
      setHeadline(geo.headline);
      setAddressLine(geo.addressLine);
      setCountryCode(geo.countryCode);
      setPlusCode(geo.plusCode);
    } catch {
      // Ignore aborts
    } finally {
      if (!controller.signal.aborted) {
        setIsLookingUpPin(false);
      }
    }
  };

  // Mount & manage Leaflet map when drawer is open on location tab
  useEffect(() => {
    if (!open || activeTab !== 'location' || !mapContainerRef.current) return;

    const parsedLat = Number(latInput);
    const parsedLng = Number(lngInput);
    const initialLat = Number.isFinite(parsedLat) ? parsedLat : config.location.lat;
    const initialLng = Number.isFinite(parsedLng) ? parsedLng : config.location.lng;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: 17,
      zoomControl: true,
    });

    const layer = L.tileLayer(
      mapLayer === 'satellite' ? ESRI_SATELLITE_URL : OSM_STREET_URL,
      {
        maxZoom: 19,
        attribution:
          mapLayer === 'satellite' ? 'Esri World Imagery' : 'OpenStreetMap',
      }
    ).addTo(map);

    const marker = L.marker([initialLat, initialLng], {
      draggable: true,
      icon: createRedPinIcon(),
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      void handlePinMoved(pos.lat, pos.lng, language);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      void handlePinMoved(e.latlng.lat, e.latlng.lng, language);
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;
    tileLayerRef.current = layer;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 160);

    return () => {
      window.clearTimeout(resizeTimer);
      if (lookupAbortRef.current) {
        lookupAbortRef.current.abort();
      }
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
      tileLayerRef.current = null;
    };
    // Intentionally initialize once per open/tab mount; layer switch handled separately
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeTab]);

  // Update tile layer when toggling Satellite / Street
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    tileLayerRef.current = L.tileLayer(
      mapLayer === 'satellite' ? ESRI_SATELLITE_URL : OSM_STREET_URL,
      {
        maxZoom: 19,
        attribution:
          mapLayer === 'satellite' ? 'Esri World Imagery' : 'OpenStreetMap',
      }
    ).addTo(map);
  }, [mapLayer]);

  if (!open) return null;

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setIsSearching(true);
    setSearchError(null);
    try {
      const results = await searchAddress(searchQuery, language);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError('Lokasi tidak ditemukan. Coba kata kunci kecamatan atau kota.');
      }
    } catch {
      setSearchError('Pencarian lokasi gagal. Periksa koneksi internet Anda.');
    } finally {
      setIsSearching(false);
    }
  };

  const selectSearchResult = (item: SearchLocationResult) => {
    const shortCode = toShortPlusCode(encodePlusCode(item.lat, item.lng, 11));
    setLatInput(item.lat.toFixed(6));
    setLngInput(item.lng.toFixed(6));
    setHeadline(item.headline);
    setAddressLine(item.addressLine);
    setCountryCode(item.countryCode);
    setPlusCode(shortCode);
    setLocationTouched(true);
    setSearchResults([]);
    setSearchQuery('');

    if (mapInstanceRef.current && markerRef.current) {
      mapInstanceRef.current.setView([item.lat, item.lng], 17);
      markerRef.current.setLatLng([item.lat, item.lng]);
    }
  };

  const syncLatLngFromInputs = (nextLatStr: string, nextLngStr: string) => {
    setLatInput(nextLatStr);
    setLngInput(nextLngStr);
    setLocationTouched(true);
    const latNum = Number(nextLatStr);
    const lngNum = Number(nextLngStr);
    if (
      Number.isFinite(latNum) &&
      Number.isFinite(lngNum) &&
      latNum >= -90 &&
      latNum <= 90 &&
      lngNum >= -180 &&
      lngNum <= 180
    ) {
      setPlusCode(toShortPlusCode(encodePlusCode(latNum, lngNum, 11)));
      if (mapInstanceRef.current && markerRef.current) {
        markerRef.current.setLatLng([latNum, lngNum]);
        mapInstanceRef.current.panTo([latNum, lngNum]);
      }
    }
  };

  const handleTimezoneChange = (nextOffset: number) => {
    setTzOffsetMinutes(nextOffset);
    setIsManualTime(true);
    const currentParsed = fromDateTimeLocalValue(dateTimeLocal, tzOffsetMinutes) ?? config.timestamp;
    setDateTimeLocal(toDateTimeLocalValue(currentParsed, nextOffset));
  };

  const handleSave = () => {
    const parsedLat = Number(latInput);
    const parsedLng = Number(lngInput);
    const finalLat =
      Number.isFinite(parsedLat) && parsedLat >= -90 && parsedLat <= 90
        ? parsedLat
        : config.location.lat;
    const finalLng =
      Number.isFinite(parsedLng) && parsedLng >= -180 && parsedLng <= 180
        ? parsedLng
        : config.location.lng;

    const finalTimestamp = isManualTime
      ? fromDateTimeLocalValue(dateTimeLocal, tzOffsetMinutes) ?? config.timestamp
      : new Date();

    onApply({
      location: {
        ...config.location,
        lat: finalLat,
        lng: finalLng,
        headline: headline.trim() || `${finalLat.toFixed(4)}, ${finalLng.toFixed(4)}`,
        addressLine: addressLine.trim() || plusCode.trim(),
        countryCode: (countryCode.trim() || 'ID').toUpperCase().slice(0, 2),
        plusCode: plusCode.trim() || toShortPlusCode(encodePlusCode(finalLat, finalLng, 11)),
        source: locationTouched ? 'manual' : config.location.source,
      },
      isManualLocation: locationTouched,
      timestamp: finalTimestamp,
      timezoneOffsetMinutes: tzOffsetMinutes,
      isManualTime,
      badgeText,
      noteText,
      language,
    });
    onClose();
  };

  const deviceOffset = getDeviceTimezoneOffsetMinutes();
  const timezoneOptions = COMMON_TIMEZONES.some((t) => t.offsetMinutes === deviceOffset)
    ? COMMON_TIMEZONES
    : [
        { label: `Perangkat (${formatGmtOffset(deviceOffset)})`, offsetMinutes: deviceOffset },
        ...COMMON_TIMEZONES,
      ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit Stamp Lokasi dan Waktu"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-white/12 bg-[#14181f] text-slate-100 sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-white">Edit Stamp Foto</h2>
            <p className="text-xs text-slate-400">
              Ubah titik peta, alamat, tanggal, badge, atau catatan
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel edit"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-2 border-b border-white/10 bg-[#0f1319] p-2">
          <button
            type="button"
            onClick={() => setActiveTab('location')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors ${
              activeTab === 'location'
                ? 'bg-[#1e2631] text-white ring-1 ring-white/15'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
            }`}
          >
            <MapPin className="h-4 w-4" />
            Lokasi & Peta
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('time_text')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors ${
              activeTab === 'time_text'
                ? 'bg-[#1e2631] text-white ring-1 ring-white/15'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
            }`}
          >
            <Clock className="h-4 w-4" />
            Waktu & Teks
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {activeTab === 'location' ? (
            <>
              {/* Search Address Bar */}
              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari alamat, gedung, atau kecamatan..."
                    className="min-h-[44px] w-full rounded-lg border border-white/12 bg-[#0b0d10] pr-3 pl-9 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching || searchQuery.trim().length < 2}
                  className="min-h-[44px] shrink-0 rounded-lg bg-[#1e2631] px-4 text-sm font-medium text-white transition-colors hover:bg-[#283241] disabled:opacity-50"
                >
                  {isSearching ? 'Mencari...' : 'Cari'}
                </button>
              </form>

              {searchError && (
                <p className="rounded-lg border border-red-500/30 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                  {searchError}
                </p>
              )}

              {searchResults.length > 0 && (
                <ul className="divide-y divide-white/10 overflow-hidden rounded-lg border border-white/12 bg-[#0b0d10]">
                  {searchResults.map((item, idx) => (
                    <li key={`${item.lat}-${item.lng}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => selectSearchResult(item)}
                        className="flex min-h-[44px] w-full flex-col items-start px-3 py-2 text-left transition-colors hover:bg-white/10"
                      >
                        <span className="text-sm font-medium text-white">{item.headline}</span>
                        <span className="line-clamp-1 text-xs text-slate-400">
                          {item.displayName}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {/* Interactive Leaflet Map Picker */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-300">
                    Ketuk peta atau geser pin merah untuk memindahkan titik lokasi
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setMapLayer((prev) => (prev === 'satellite' ? 'street' : 'satellite'))
                      }
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-white/12 bg-[#0b0d10] px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      {mapLayer === 'satellite' ? 'Peta Jalan' : 'Satelit'}
                    </button>
                    {allowResetLiveGps && onResetToLiveGps && (
                      <button
                        type="button"
                        onClick={() => {
                          onResetToLiveGps();
                          onClose();
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-2.5 text-xs font-medium text-emerald-300 hover:bg-emerald-900/60"
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        GPS Saat Ini
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative h-52 w-full overflow-hidden rounded-xl border border-white/15 sm:h-60">
                  <div ref={mapContainerRef} className="h-full w-full" />
                  {isLookingUpPin && (
                    <div className="pointer-events-none absolute top-2 right-2 z-[400] rounded-md bg-[#0b0d10]/85 px-2.5 py-1 text-xs text-slate-200">
                      Mengambil nama alamat...
                    </div>
                  )}
                </div>
              </div>

              {/* Editable Location Text Fields */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-xs font-medium text-slate-300">
                    Judul Lokasi (Baris Utama)
                  </span>
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => {
                      setHeadline(e.target.value);
                      setLocationTouched(true);
                    }}
                    placeholder="Contoh: Tamalanrea, South Sulawesi, Indonesia"
                    className="min-h-[44px] w-full rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-xs font-medium text-slate-300">
                    Baris Alamat & Plus Code
                  </span>
                  <textarea
                    rows={2}
                    value={addressLine}
                    onChange={(e) => {
                      setAddressLine(e.target.value);
                      setLocationTouched(true);
                    }}
                    placeholder="VF8P+WMQ, Tamalanrea, South Sulawesi 90245, Indonesia"
                    className="w-full rounded-lg border border-white/12 bg-[#0b0d10] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-300">
                    Latitude
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={latInput}
                    onChange={(e) => syncLatLngFromInputs(e.target.value, lngInput)}
                    className="min-h-[44px] w-full rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-300">
                    Longitude
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={lngInput}
                    onChange={(e) => syncLatLngFromInputs(latInput, e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-300">
                    Plus Code
                  </span>
                  <input
                    type="text"
                    value={plusCode}
                    onChange={(e) => {
                      setPlusCode(e.target.value);
                      setLocationTouched(true);
                    }}
                    className="min-h-[44px] w-full rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-300">
                    Kode Bendera Negara (ISO 2 huruf)
                  </span>
                  <input
                    type="text"
                    maxLength={2}
                    value={countryCode}
                    onChange={(e) => {
                      setCountryCode(e.target.value.toUpperCase());
                      setLocationTouched(true);
                    }}
                    placeholder="ID"
                    className="min-h-[44px] w-full rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-sm uppercase text-white focus:border-emerald-500 focus:outline-none"
                  />
                </label>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {/* Time Mode Toggle */}
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0b0d10] p-3">
                <div>
                  <p className="text-sm font-medium text-white">Waktu Otomatis</p>
                  <p className="text-xs text-slate-400">
                    {isManualTime
                      ? 'Memakai tanggal dan jam manual'
                      : 'Mengikuti jam perangkat secara langsung'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!isManualTime}
                  onClick={() => {
                    const nextAuto = isManualTime;
                    setIsManualTime(!nextAuto);
                    if (nextAuto) {
                      const now = new Date();
                      const devOff = getDeviceTimezoneOffsetMinutes(now);
                      setTzOffsetMinutes(devOff);
                      setDateTimeLocal(toDateTimeLocalValue(now, devOff));
                    }
                  }}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                    !isManualTime ? 'bg-emerald-500' : 'bg-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      !isManualTime ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-300">
                    Tanggal & Jam Stamp
                  </span>
                  <input
                    type="datetime-local"
                    value={dateTimeLocal}
                    onChange={(e) => {
                      setDateTimeLocal(e.target.value);
                      setIsManualTime(true);
                    }}
                    className="min-h-[44px] w-full rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-300">
                    Zona Waktu
                  </span>
                  <select
                    value={tzOffsetMinutes}
                    onChange={(e) => handleTimezoneChange(Number(e.target.value))}
                    className="min-h-[44px] w-full rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  >
                    {timezoneOptions.map((tz) => (
                      <option key={tz.offsetMinutes} value={tz.offsetMinutes}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Stamp Language Format */}
              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-300">
                  Format Bahasa Tanggal Stamp
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                      language === 'en'
                        ? 'border-emerald-500 bg-emerald-950/40 text-white'
                        : 'border-white/10 bg-[#0b0d10] text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="block font-semibold">Inggris (Default)</span>
                    <span className="text-[11px] text-slate-400">
                      Wednesday, 02:26 PM GMT +08:00
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('id')}
                    className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                      language === 'id'
                        ? 'border-emerald-500 bg-emerald-950/40 text-white'
                        : 'border-white/10 bg-[#0b0d10] text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="block font-semibold">Indonesia</span>
                    <span className="text-[11px] text-slate-400">
                      Rabu, 14:26 GMT +08:00
                    </span>
                  </button>
                </div>
              </div>

              {/* Badge & Note Texts */}
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-300">
                  Teks Badge Pojok Kanan Atas
                </span>
                <input
                  type="text"
                  value={badgeText}
                  onChange={(e) => setBadgeText(e.target.value)}
                  placeholder="Kosongkan untuk menyembunyikan badge"
                  className="min-h-[44px] w-full rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-300">
                  Catatan (Note)
                </span>
                <input
                  type="text"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Kosongkan jika tidak ingin menampilkan baris Note"
                  className="min-h-[44px] w-full rounded-lg border border-white/12 bg-[#0b0d10] px-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </label>

              <button
                type="button"
                onClick={() => {
                  setBadgeText('GPS Map Camera');
                  setNoteText('Captured by GPS Map Camera');
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Kembalikan teks badge & catatan ke default
              </button>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="safe-pb flex items-center justify-between gap-2.5 border-t border-white/10 bg-[#0f1319] px-4 py-3">
          {onLogout ? (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/12 px-3 text-xs font-medium text-slate-300 transition-colors hover:border-red-500/40 hover:bg-red-950/40 hover:text-red-200"
            >
              <Lock className="h-3.5 w-3.5" />
              Kunci Edit
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-white/12 px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-white/10"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[44px] rounded-lg bg-emerald-500 px-5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              Terapkan Stamp
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
