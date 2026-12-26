import { useEffect, useRef } from 'react';
import type { StampConfig } from '../types/stamp';
import { formatCoordinates, formatStampDate } from '../utils/formatters';
import { renderSatelliteMiniMapToCanvas } from '../utils/mapTiles';
import { CountryFlagBadge } from './CountryFlagBadge';

interface StampPreviewOverlayProps {
  config: StampConfig;
  isGeocoding?: boolean;
  canEdit?: boolean;
  onEditClick?: () => void;
}

export function StampPreviewOverlay({
  config,
  isGeocoding = false,
  canEdit = false,
  onEditClick,
}: StampPreviewOverlayProps) {
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapBoxRef = useRef<HTMLDivElement | null>(null);

  const { lat, lng, heading, headline, addressLine, countryCode, plusCode } = config.location;
  const coordsText = formatCoordinates(lat, lng);
  const dateText = formatStampDate(
    config.timestamp,
    config.timezoneOffsetMinutes,
    config.language
  );
  const noteTrimmed = config.noteText.trim();
  const badgeTrimmed = config.badgeText.trim();

  useEffect(() => {
    let active = true;
    const canvas = mapCanvasRef.current;
    const box = mapBoxRef.current;
    if (!canvas || !box) return;

    const drawMap = () => {
      if (!active) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(84, Math.round(box.clientWidth * dpr));
      const h = Math.max(84, Math.round(box.clientHeight * dpr));
      void renderSatelliteMiniMapToCanvas(canvas, w, h, lat, lng, heading);
    };

    drawMap();

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(drawMap) : null;
    observer?.observe(box);

    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [lat, lng, heading]);

  const innerContent = (
    <>
      {badgeTrimmed && (
        <div className="flex justify-end pr-0.5">
          <div className="inline-flex items-center gap-1.5 rounded-t-md bg-[#0c0f14]/82 px-2.5 py-1 text-[10px] font-medium text-slate-100 sm:text-xs">
            <span
              aria-hidden="true"
              className="relative inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] bg-slate-900 ring-1 ring-white/30"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="absolute h-1 w-1 rounded-full bg-red-500" />
            </span>
            <span className="max-w-[180px] truncate">{badgeTrimmed}</span>
          </div>
        </div>
      )}

      <div className="flex items-stretch gap-1.5 sm:gap-2.5">
        <div
          ref={mapBoxRef}
          className="relative w-[86px] shrink-0 overflow-hidden rounded-lg border border-white/20 bg-[#1b2420] sm:w-[126px] md:w-[144px]"
        >
          <canvas
            ref={mapCanvasRef}
            className="block h-full w-full"
            aria-label="Peta satelit mini posisi foto"
          />
        </div>

        <div
          className={`min-w-0 flex-1 rounded-lg rounded-tr-none border border-white/12 bg-[#0a0d12]/74 px-2.5 py-2 text-white sm:px-3.5 sm:py-2.5 ${
            canEdit ? 'transition-colors group-hover:border-emerald-400/50' : ''
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="line-clamp-2 text-[13px] leading-snug font-medium text-white sm:text-base md:text-lg">
              {headline || `${lat.toFixed(4)}, ${lng.toFixed(4)}`}
            </p>
            {isGeocoding && (
              <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-slate-300">
                Memuat...
              </span>
            )}
          </div>

          <div className="mt-1 mb-1 flex items-center gap-1.5">
            <CountryFlagBadge countryCode={countryCode} className="h-3 w-[18px] sm:h-3.5 sm:w-[22px]" />
          </div>

          <p className="line-clamp-2 text-[10px] leading-snug text-white/95 sm:text-xs md:text-[13px]">
            {addressLine || plusCode}
          </p>
          <p className="mt-0.5 truncate text-[10px] leading-snug text-white/95 sm:text-xs md:text-[13px]">
            {coordsText}
          </p>
          <p className="mt-0.5 truncate text-[10px] leading-snug text-white/95 sm:text-xs md:text-[13px]">
            {dateText}
          </p>
          {noteTrimmed && (
            <p className="mt-0.5 line-clamp-1 text-[10px] leading-snug text-slate-100/95 sm:text-xs md:text-[13px]">
              Note : {noteTrimmed}
            </p>
          )}
        </div>
      </div>
    </>
  );

  if (!canEdit || !onEditClick) {
    return (
      <div className="pointer-events-none w-full px-2.5 pb-2.5 sm:px-4 sm:pb-4">
        <div className="font-stamp relative block w-full text-left">
          {innerContent}
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-auto w-full px-2.5 pb-2.5 sm:px-4 sm:pb-4">
      <button
        type="button"
        onClick={onEditClick}
        aria-label="Ketuk untuk mengedit lokasi, waktu, atau catatan stamp"
        className="font-stamp group relative block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
      >
        {innerContent}
      </button>
    </div>
  );
}
