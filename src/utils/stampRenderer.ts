import type { AspectMode, StampConfig } from '../types/stamp';
import { formatCoordinates, formatStampDate } from './formatters';
import { renderSatelliteMiniMapToCanvas } from './mapTiles';
import { drawCountryFlagOnCanvas } from './flagCanvas';

export interface RenderedPhotoResult {
  blob: Blob;
  thumbnailBlob: Blob;
  width: number;
  height: number;
}

export interface RenderOptions {
  mirrorHorizontal?: boolean;
  aspectMode?: AspectMode;
  quality?: number;
}

const MAX_OUTPUT_EDGE = 2560;
const THUMB_MAX_WIDTH = 420;

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];

  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) {
        // Fill remaining words onto last line and truncate gracefully if needed
        const restIndex = words.indexOf(word);
        let tail = words.slice(restIndex).join(' ');
        while (ctx.measureText(tail).width > maxWidth && tail.length > 4) {
          tail = `${tail.slice(0, -4).trimEnd()}...`;
        }
        lines.push(tail);
        return lines;
      }
    }
  }

  if (current) {
    let finalLine = current;
    while (ctx.measureText(finalLine).width > maxWidth && finalLine.length > 4) {
      finalLine = `${finalLine.slice(0, -4).trimEnd()}...`;
    }
    lines.push(finalLine);
  }

  return lines;
}

function drawBadgeCameraIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
) {
  ctx.save();
  traceRoundedRect(ctx, x, y, size, size, size * 0.22);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = Math.max(1, size * 0.06);
  ctx.stroke();

  // Green horizon + red mini map pin inside badge icon
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.arc(x + size * 0.5, y + size * 0.54, size * 0.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(x + size * 0.5, y + size * 0.44, size * 0.16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x + size * 0.5, y + size * 0.44, size * 0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function getSourceDimensions(
  source: HTMLVideoElement | ImageBitmap | HTMLImageElement
): { srcW: number; srcH: number } {
  if (source instanceof HTMLVideoElement) {
    return { srcW: source.videoWidth || 1280, srcH: source.videoHeight || 720 };
  }
  if (source instanceof HTMLImageElement) {
    return { srcW: source.naturalWidth || source.width, srcH: source.naturalHeight || source.height };
  }
  return { srcW: source.width, srcH: source.height };
}

function computeCropRect(
  srcW: number,
  srcH: number,
  aspectMode: AspectMode
): { sx: number; sy: number; sw: number; sh: number } {
  if (aspectMode === 'full') {
    return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  }

  const targetRatio =
    srcW >= srcH
      ? aspectMode === '16:9'
        ? 16 / 9
        : 4 / 3
      : aspectMode === '16:9'
        ? 9 / 16
        : 3 / 4;

  const srcRatio = srcW / srcH;
  if (Math.abs(srcRatio - targetRatio) < 0.01) {
    return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  }

  if (srcRatio > targetRatio) {
    const sw = srcH * targetRatio;
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH };
  } else {
    const sh = srcW / targetRatio;
    return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh };
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Gagal membuat file gambar JPEG.'));
      },
      'image/jpeg',
      quality
    );
  });
}

/**
 * Composites the raw photo and the GPS Map Camera stamp overlay onto a high-res canvas.
 */
export async function renderStampedPhoto(
  source: HTMLVideoElement | ImageBitmap | HTMLImageElement,
  config: StampConfig,
  options: RenderOptions = {}
): Promise<RenderedPhotoResult> {
  const { mirrorHorizontal = false, aspectMode = 'full', quality = 0.92 } = options;

  const { srcW, srcH } = getSourceDimensions(source);
  const { sx, sy, sw, sh } = computeCropRect(srcW, srcH, aspectMode);

  // Cap largest dimension while preserving exact aspect ratio
  const scaleDown = Math.min(1, MAX_OUTPUT_EDGE / Math.max(sw, sh));
  const width = Math.max(320, Math.round(sw * scaleDown));
  const height = Math.max(320, Math.round(sh * scaleDown));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D tidak tersedia pada browser ini.');
  }

  // Ensure Roboto font is ready if already loaded
  if (document.fonts && document.fonts.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => window.setTimeout(r, 400)),
      ]);
    } catch {
      // Ignore font readiness issues
    }
  }

  // 1. Draw base photo (optionally mirrored horizontally for front camera selfie parity)
  ctx.save();
  if (mirrorHorizontal) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, width, height);
  ctx.restore();

  // 2. Compute proportional responsive stamp geometry
  const isPortrait = height > width;
  const minEdge = Math.min(width, height);
  const outerMarginX = Math.round(width * (isPortrait ? 0.028 : 0.024));
  const outerMarginBottom = Math.round(height * (isPortrait ? 0.022 : 0.028));
  const gap = Math.round(width * (isPortrait ? 0.018 : 0.012));

  // Typography base size calibrated to match the reference photo at 1600x900 and scale cleanly to portrait
  const refUnit = isPortrait ? width * 1.15 : minEdge;
  const bodyFontSize = Math.max(11, Math.round(refUnit * 0.0255));
  const headlineFontSize = Math.max(14, Math.round(bodyFontSize * 1.48));
  const badgeFontSize = Math.max(10, Math.round(bodyFontSize * 0.84));
  const lineGap = Math.round(bodyFontSize * 0.34);
  const cardPadX = Math.round(bodyFontSize * 0.88);
  const cardPadY = Math.round(bodyFontSize * 0.72);
  const cornerRadius = Math.max(8, Math.round(minEdge * 0.016));

  // Decide map width first so we know exact available text width for wrapping
  const totalInnerWidth = width - outerMarginX * 2;
  const estimatedMapWidth = Math.round(
    isPortrait ? totalInnerWidth * 0.275 : Math.min(totalInnerWidth * 0.22, height * 0.28)
  );
  const cardWidth = totalInnerWidth - estimatedMapWidth - gap;
  const textMaxWidth = Math.max(120, cardWidth - cardPadX * 2);

  // Prepare text content
  const headlineText = config.location.headline.trim() || `${config.location.lat.toFixed(4)}, ${config.location.lng.toFixed(4)}`;
  const addressText = config.location.addressLine.trim() || config.location.plusCode;
  const coordsText = formatCoordinates(config.location.lat, config.location.lng);
  const dateText = formatStampDate(config.timestamp, config.timezoneOffsetMinutes, config.language);
  const noteTrimmed = config.noteText.trim();
  const noteText = noteTrimmed ? `Note : ${noteTrimmed}` : '';
  const badgeTrimmed = config.badgeText.trim();

  // Measure wrapped lines
  ctx.font = `500 ${headlineFontSize}px Roboto, system-ui, sans-serif`;
  const headlineLines = wrapText(ctx, headlineText, textMaxWidth, 2);

  ctx.font = `400 ${bodyFontSize}px Roboto, system-ui, sans-serif`;
  const addressLines = wrapText(ctx, addressText, textMaxWidth, 2);
  const noteLines = noteText ? wrapText(ctx, noteText, textMaxWidth, 2) : [];

  const flagHeight = Math.round(bodyFontSize * 0.92);
  const flagWidth = Math.round(flagHeight * 1.48);

  // Calculate exact card height to avoid clipping any wrapped lines
  const headlineBlockH = headlineLines.length * Math.round(headlineFontSize * 1.2);
  const flagBlockH = flagHeight + Math.round(lineGap * 1.4);
  const addressBlockH = addressLines.length * Math.round(bodyFontSize * 1.32);
  const coordsBlockH = Math.round(bodyFontSize * 1.32);
  const dateBlockH = Math.round(bodyFontSize * 1.32);
  const noteBlockH = noteLines.length > 0 ? noteLines.length * Math.round(bodyFontSize * 1.32) : 0;

  const contentHeight =
    headlineBlockH +
    Math.round(lineGap * 0.65) +
    flagBlockH +
    Math.round(lineGap * 0.5) +
    addressBlockH +
    coordsBlockH +
    dateBlockH +
    noteBlockH;

  const cardHeight = Math.max(estimatedMapWidth, contentHeight + cardPadY * 2);

  // Final horizontal alignment: keep square map on landscape if card grew slightly taller (capped cleanly)
  const mapWidth = isPortrait
    ? estimatedMapWidth
    : Math.min(Math.round(cardHeight * 0.96), Math.round(totalInnerWidth * 0.25));
  const finalCardWidth = totalInnerWidth - mapWidth - gap;
  const finalCardX = outerMarginX + mapWidth + gap;
  const blockY = height - outerMarginBottom - cardHeight;

  // 3. Draw floating top-right badge tab docked on top of the right info card
  if (badgeTrimmed) {
    ctx.save();
    ctx.font = `500 ${badgeFontSize}px Roboto, system-ui, sans-serif`;
    const iconSize = Math.round(badgeFontSize * 1.25);
    const badgePadX = Math.round(badgeFontSize * 0.68);
    const badgePadY = Math.round(badgeFontSize * 0.42);
    const badgeTextW = ctx.measureText(badgeTrimmed).width;
    const badgeW = Math.min(finalCardWidth * 0.72, badgePadX * 2 + iconSize + badgeFontSize * 0.45 + badgeTextW);
    const badgeH = iconSize + badgePadY * 2;
    const badgeX = finalCardX + finalCardWidth - badgeW;
    const badgeY = blockY - badgeH + Math.round(cornerRadius * 0.35);

    // Top-rounded tab shape
    const r = Math.max(6, Math.round(cornerRadius * 0.62));
    ctx.beginPath();
    ctx.moveTo(badgeX + r, badgeY);
    ctx.arcTo(badgeX + badgeW, badgeY, badgeX + badgeW, badgeY + badgeH, r);
    ctx.lineTo(badgeX + badgeW, badgeY + badgeH);
    ctx.lineTo(badgeX, badgeY + badgeH);
    ctx.lineTo(badgeX, badgeY + r);
    ctx.arcTo(badgeX, badgeY, badgeX + r, badgeY, r);
    ctx.closePath();
    ctx.fillStyle = 'rgba(12, 15, 20, 0.80)';
    ctx.fill();

    drawBadgeCameraIcon(ctx, badgeX + badgePadX, badgeY + (badgeH - iconSize) / 2, iconSize);

    ctx.fillStyle = '#f8fafc';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(
      badgeTrimmed,
      badgeX + badgePadX + iconSize + badgeFontSize * 0.42,
      badgeY + badgeH / 2 + 0.5,
      badgeW - badgePadX * 2 - iconSize - badgeFontSize * 0.42
    );
    ctx.restore();
  }

  // 4. Render left satellite mini-map onto an offscreen canvas and draw with rounded clip
  const mapCanvas = document.createElement('canvas');
  await renderSatelliteMiniMapToCanvas(
    mapCanvas,
    mapWidth,
    cardHeight,
    config.location.lat,
    config.location.lng,
    config.location.heading
  );

  ctx.save();
  traceRoundedRect(ctx, outerMarginX, blockY, mapWidth, cardHeight, cornerRadius);
  ctx.clip();
  ctx.drawImage(mapCanvas, outerMarginX, blockY, mapWidth, cardHeight);
  ctx.restore();

  // Subtle crisp border around mini-map
  ctx.save();
  traceRoundedRect(ctx, outerMarginX, blockY, mapWidth, cardHeight, cornerRadius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
  ctx.lineWidth = Math.max(1, minEdge * 0.0014);
  ctx.stroke();
  ctx.restore();

  // 5. Draw right dark semi-transparent card
  ctx.save();
  traceRoundedRect(ctx, finalCardX, blockY, finalCardWidth, cardHeight, cornerRadius);
  ctx.fillStyle = 'rgba(10, 13, 18, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = Math.max(1, minEdge * 0.0012);
  ctx.stroke();
  ctx.restore();

  // 6. Draw crisp typography & country flag inside the card
  const textX = finalCardX + cardPadX;
  let cursorY = blockY + cardPadY + Math.max(0, (cardHeight - cardPadY * 2 - contentHeight) / 2);

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = Math.max(2, bodyFontSize * 0.12);

  // Headline
  ctx.fillStyle = '#ffffff';
  ctx.font = `500 ${headlineFontSize}px Roboto, system-ui, sans-serif`;
  for (const line of headlineLines) {
    ctx.fillText(line, textX, cursorY);
    cursorY += Math.round(headlineFontSize * 1.2);
  }
  cursorY += Math.round(lineGap * 0.65);

  // Country flag directly below headline (matching reference photo)
  ctx.shadowColor = 'transparent';
  await drawCountryFlagOnCanvas(
    ctx,
    config.location.countryCode,
    textX,
    cursorY,
    flagWidth,
    flagHeight
  );
  cursorY += flagBlockH + Math.round(lineGap * 0.5);

  // Restore text shadow for body lines
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = Math.max(2, bodyFontSize * 0.1);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.font = `400 ${bodyFontSize}px Roboto, system-ui, sans-serif`;

  const bodyLineStep = Math.round(bodyFontSize * 1.32);

  // Address + Plus Code
  for (const line of addressLines) {
    ctx.fillText(line, textX, cursorY);
    cursorY += bodyLineStep;
  }

  // Coordinates
  ctx.fillText(coordsText, textX, cursorY);
  cursorY += bodyLineStep;

  // Date & Time
  ctx.fillText(dateText, textX, cursorY);
  cursorY += bodyLineStep;

  // Note (only if present)
  if (noteLines.length > 0) {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
    for (const line of noteLines) {
      ctx.fillText(line, textX, cursorY);
      cursorY += bodyLineStep;
    }
  }

  ctx.restore();

  // 7. Export high-res JPEG & lightweight gallery thumbnail
  const blob = await canvasToBlob(canvas, quality);

  const thumbScale = Math.min(1, THUMB_MAX_WIDTH / width);
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.max(120, Math.round(width * thumbScale));
  thumbCanvas.height = Math.max(120, Math.round(height * thumbScale));
  const thumbCtx = thumbCanvas.getContext('2d');
  if (thumbCtx) {
    thumbCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
  }
  const thumbnailBlob = thumbCtx ? await canvasToBlob(thumbCanvas, 0.78) : blob;

  return { blob, thumbnailBlob, width, height };
}
