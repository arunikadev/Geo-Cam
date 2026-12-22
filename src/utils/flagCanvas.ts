/**
 * Reliable country flag rendering for HTML5 Canvas (avoids Windows Chrome rendering
 * flag emojis like 🇮🇩 as plain "ID" letters).
 */

const flagImageCache = new Map<string, HTMLImageElement>();

function loadFlagImage(countryCode: string): Promise<HTMLImageElement | null> {
  const code = countryCode.trim().toLowerCase();
  if (!/^[a-z]{2}$/.test(code)) return Promise.resolve(null);

  const cached = flagImageCache.get(code);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;

    const finish = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };

    const timer = window.setTimeout(() => finish(null), 2500);

    img.onload = () => {
      flagImageCache.set(code, img);
      finish(img);
    };
    img.onerror = () => finish(null);
    img.src = `https://flagcdn.com/w80/${code}.png`;
  });
}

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

function drawBuiltInVectorFlag(
  ctx: CanvasRenderingContext2D,
  code: string,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  switch (code) {
    case 'ID': {
      ctx.fillStyle = '#ce1126';
      ctx.fillRect(x, y, w, h / 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y + h / 2, w, h / 2);
      return true;
    }
    case 'JP': {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#bc002d';
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2, h * 0.3, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }
    case 'PL': {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, w, h / 2);
      ctx.fillStyle = '#dc143c';
      ctx.fillRect(x, y + h / 2, w, h / 2);
      return true;
    }
    case 'NL': {
      ctx.fillStyle = '#ae1c28';
      ctx.fillRect(x, y, w, h / 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y + h / 3, w, h / 3);
      ctx.fillStyle = '#21468b';
      ctx.fillRect(x, y + (h * 2) / 3, w, h / 3);
      return true;
    }
    case 'FR': {
      ctx.fillStyle = '#0055a4';
      ctx.fillRect(x, y, w / 3, h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + w / 3, y, w / 3, h);
      ctx.fillStyle = '#ef4135';
      ctx.fillRect(x + (w * 2) / 3, y, w / 3, h);
      return true;
    }
    case 'DE': {
      ctx.fillStyle = '#000000';
      ctx.fillRect(x, y, w, h / 3);
      ctx.fillStyle = '#dd0000';
      ctx.fillRect(x, y + h / 3, w, h / 3);
      ctx.fillStyle = '#ffce00';
      ctx.fillRect(x, y + (h * 2) / 3, w, h / 3);
      return true;
    }
    default:
      return false;
  }
}

export async function drawCountryFlagOnCanvas(
  ctx: CanvasRenderingContext2D,
  countryCode: string,
  x: number,
  y: number,
  w: number,
  h: number
): Promise<void> {
  const code = (countryCode || 'ID').trim().toUpperCase();
  const radius = Math.max(2, h * 0.14);

  ctx.save();
  traceRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();

  const drewVector = drawBuiltInVectorFlag(ctx, code, x, y, w, h);
  if (!drewVector) {
    const img = await loadFlagImage(code);
    if (img) {
      ctx.drawImage(img, x, y, w, h);
    } else {
      ctx.fillStyle = '#334155';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `700 ${Math.round(h * 0.58)}px Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(code.slice(0, 2), x + w / 2, y + h / 2 + 0.5);
    }
  }

  ctx.restore();

  // Crisp subtle edge border so white stripes stay visible
  ctx.save();
  traceRoundedRect(ctx, x, y, w, h, radius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = Math.max(0.8, h * 0.04);
  ctx.stroke();
  ctx.restore();
}
