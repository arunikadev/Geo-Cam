/**
 * Web Mercator tile math + CORS-safe Esri World Imagery satellite mini-map renderer.
 */

const TILE_SIZE = 256;
const DEFAULT_ZOOM = 17;
const TILE_TIMEOUT_MS = 4000;

const tileCache = new Map<string, HTMLImageElement>();

export function latLngToTileCoords(lat: number, lng: number, zoom: number) {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const n = Math.pow(2, zoom);
  const xFloat = ((lng + 180) / 360) * n;
  const latRad = (clampedLat * Math.PI) / 180;
  const yFloat =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { xFloat, yFloat, n };
}

function getEsriTileUrl(z: number, x: number, y: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}

function loadTileImage(url: string): Promise<HTMLImageElement | null> {
  const cached = tileCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;

    const finish = (value: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(value);
    };

    const timer = window.setTimeout(() => {
      finish(null);
    }, TILE_TIMEOUT_MS);

    img.onload = () => {
      if (tileCache.size > 80) {
        const firstKey = tileCache.keys().next().value;
        if (firstKey) tileCache.delete(firstKey);
      }
      tileCache.set(url, img);
      finish(img);
    };

    img.onerror = () => {
      finish(null);
    };

    img.src = url;
  });
}

function drawOfflineSatelliteFallback(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
) {
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#1e2b24');
  grad.addColorStop(0.5, '#24302a');
  grad.addColorStop(1, '#1a2420');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle topographic grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = Math.max(1, width * 0.005);
  const step = width / 5;
  for (let x = step; x < width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = step; y < height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Stylized road-like diagonals
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.16)';
  ctx.lineWidth = Math.max(1.5, width * 0.015);
  ctx.beginPath();
  ctx.moveTo(0, height * 0.65);
  ctx.lineTo(width, height * 0.32);
  ctx.moveTo(width * 0.35, 0);
  ctx.lineTo(width * 0.62, height);
  ctx.stroke();
}

function drawPinAndHeadingCone(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  headingDeg: number | null
) {
  const cx = width / 2;
  const cy = height * 0.52;
  const unit = Math.min(width, height);

  // Subtle translucent blue directional heading cone (matching reference look)
  // 0 deg = North (up), 165 deg = downward-right like the reference image
  const angleDeg = headingDeg !== null && Number.isFinite(headingDeg) ? headingDeg : 168;
  const angleRad = ((angleDeg - 90) * Math.PI) / 180;
  const coneLength = unit * 0.38;
  const coneSpread = (26 * Math.PI) / 180;

  ctx.save();
  const coneGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, coneLength);
  coneGrad.addColorStop(0, 'rgba(37, 99, 235, 0.65)');
  coneGrad.addColorStop(0.65, 'rgba(59, 130, 246, 0.28)');
  coneGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, coneLength, angleRad - coneSpread, angleRad + coneSpread);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crisp red map teardrop pin anchored with tip at (cx, cy)
  const pinRadius = unit * 0.088;
  const pinHeight = unit * 0.255;
  const headY = cy - pinHeight + pinRadius;

  ctx.save();
  // Ground shadow ellipse
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + unit * 0.01, pinRadius * 0.62, pinRadius * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();

  // Teardrop body
  ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
  ctx.shadowBlur = unit * 0.03;
  ctx.shadowOffsetY = unit * 0.012;
  ctx.fillStyle = '#ea4335';
  ctx.beginPath();
  ctx.arc(cx, headY, pinRadius, Math.PI * 0.82, Math.PI * 2.18, false);
  ctx.quadraticCurveTo(cx + pinRadius * 0.72, cy - pinHeight * 0.3, cx, cy);
  ctx.quadraticCurveTo(cx - pinRadius * 0.72, cy - pinHeight * 0.3, cx - pinRadius * Math.cos(Math.PI * 0.18), headY + pinRadius * Math.sin(Math.PI * 0.18));
  ctx.closePath();
  ctx.fill();

  // Crisp subtle red stroke
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = Math.max(1, unit * 0.008);
  ctx.stroke();

  // Dark inner dot inside pin head
  ctx.fillStyle = '#7f1d1d';
  ctx.beginPath();
  ctx.arc(cx, headY, pinRadius * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Renders a CORS-safe stitched Esri World Imagery satellite mini-map onto the given canvas.
 * Falls back gracefully to a stylized dark map grid if offline or tiles fail.
 */
export async function renderSatelliteMiniMapToCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  lat: number,
  lng: number,
  headingDeg: number | null,
  zoom = DEFAULT_ZOOM
): Promise<boolean> {
  const safeW = Math.max(64, Math.round(width));
  const safeH = Math.max(64, Math.round(height));
  canvas.width = safeW;
  canvas.height = safeH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const { xFloat, yFloat, n } = latLngToTileCoords(lat, lng, zoom);
  const centerTileX = Math.floor(xFloat);
  const centerTileY = Math.floor(yFloat);
  const fracX = xFloat - centerTileX;
  const fracY = yFloat - centerTileY;

  const tileRequests: Array<{
    dx: number;
    dy: number;
    promise: Promise<HTMLImageElement | null>;
  }> = [];

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const wrappedX = ((centerTileX + dx) % n + n) % n;
      const clampedY = centerTileY + dy;
      if (clampedY < 0 || clampedY >= n) continue;
      tileRequests.push({
        dx,
        dy,
        promise: loadTileImage(getEsriTileUrl(zoom, wrappedX, clampedY)),
      });
    }
  }

  const results = await Promise.all(
    tileRequests.map(async (req) => ({
      dx: req.dx,
      dy: req.dy,
      img: await req.promise,
    }))
  );

  const loadedCount = results.filter((r) => r.img !== null).length;

  ctx.clearRect(0, 0, safeW, safeH);

  if (loadedCount === 0) {
    drawOfflineSatelliteFallback(ctx, safeW, safeH);
  } else {
    // Draw dark base first in case one edge tile missed
    ctx.fillStyle = '#1b2420';
    ctx.fillRect(0, 0, safeW, safeH);

    // Zoom scale so ~1.25 tiles fit across the mini-map (sharp neighbourhood view like reference)
    const scale = Math.max(safeW, safeH) / (TILE_SIZE * 1.15);
    const drawTileSize = TILE_SIZE * scale;
    const centerPxX = safeW / 2;
    const centerPxY = safeH / 2;

    for (const item of results) {
      if (!item.img) continue;
      const drawX = centerPxX + (item.dx - fracX) * drawTileSize;
      const drawY = centerPxY + (item.dy - fracY) * drawTileSize;
      ctx.drawImage(item.img, drawX, drawY, drawTileSize + 0.5, drawTileSize + 0.5);
    }

    // Subtle dark vignette at bottom so map edge looks crisp
    const bottomGrad = ctx.createLinearGradient(0, safeH * 0.72, 0, safeH);
    bottomGrad.addColorStop(0, 'rgba(0,0,0,0)');
    bottomGrad.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = bottomGrad;
    ctx.fillRect(0, safeH * 0.72, safeW, safeH * 0.28);
  }

  drawPinAndHeadingCone(ctx, safeW, safeH, headingDeg);

  // Subtle clean attribution label at bottom-left
  const labelFontSize = Math.max(8, Math.round(Math.min(safeW, safeH) * 0.085));
  ctx.save();
  ctx.font = `500 ${labelFontSize}px Roboto, system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 3;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
  ctx.fillText('Esri Satellite', safeW * 0.06, safeH - safeH * 0.05);
  ctx.restore();

  return loadedCount > 0;
}
