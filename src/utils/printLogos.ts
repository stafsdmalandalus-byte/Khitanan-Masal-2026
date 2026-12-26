import { ALL_LOGO_VARIANTS, LOGO_REGISTRY } from '../components/InstitutionLogo';

const downscaledCache = new Map<string, Promise<string>>();
const sevenLogoStripCache = new Map<number, Promise<string | null>>();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Downscales oversized local PNG assets once via an offscreen canvas so Chrome Print Preview
 * never hangs cloning hundreds of 3000px–4770px raw image bitmaps.
 */
export function getCompactPrintLogo(src: string, maxSide = 140): Promise<string> {
  const key = `${src}::${maxSide}`;
  const existing = downscaledCache.get(key);
  if (existing) return existing;

  const task = loadImage(src)
    .then((img) => {
      const natW = img.naturalWidth || maxSide;
      const natH = img.naturalHeight || maxSide;
      if (Math.max(natW, natH) <= maxSide) {
        return src;
      }

      const scale = maxSide / Math.max(natW, natH);
      const targetW = Math.max(1, Math.round(natW * scale));
      const targetH = Math.max(1, Math.round(natH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return src;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, targetW, targetH);
      return canvas.toDataURL('image/png');
    })
    .catch(() => src);

  downscaledCache.set(key, task);
  return task;
}

/**
 * Composites all 7 official logos into a single lightweight PNG strip (~10 KB)
 * with #004D40 contrast frames baked in for white logos (Markaz & Sedekah Kreatif).
 */
export function getSevenLogoStripDataUrl(badgeH = 96): Promise<string | null> {
  const existing = sevenLogoStripCache.get(badgeH);
  if (existing) return existing;

  const task = (async () => {
    try {
      const loaded = await Promise.all(
        ALL_LOGO_VARIANTS.map(async (variant) => {
          const meta = LOGO_REGISTRY[variant];
          const img = await loadImage(meta.src);
          return { variant, meta, img };
        })
      );

      const scaleFactor = badgeH / 96;
      const iconMaxH = Math.round(82 * scaleFactor);
      const iconMaxW = Math.round(114 * scaleFactor);
      const gap = Math.round(7 * scaleFactor);

      const items = loaded.map(({ meta, img }) => {
        const natW = img.naturalWidth || 64;
        const natH = img.naturalHeight || 64;
        const scale = Math.min(iconMaxH / natH, iconMaxW / natW);
        const drawW = Math.max(16, Math.round(natW * scale));
        const drawH = Math.max(16, Math.round(natH * scale));
        const padX = Math.round((meta.needsDarkBg ? 10 : 2) * scaleFactor);
        const boxW = drawW + padX * 2;
        return { meta, img, drawW, drawH, boxW };
      });

      const totalW =
        items.reduce((sum, item) => sum + item.boxW, 0) + gap * Math.max(0, items.length - 1);

      const canvas = document.createElement('canvas');
      canvas.width = totalW;
      canvas.height = badgeH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      let cursorX = 0;
      const radius = Math.round(14 * scaleFactor);
      for (const item of items) {
        if (item.meta.needsDarkBg) {
          drawRoundedRect(ctx, cursorX, 0, item.boxW, badgeH, radius);
          ctx.fillStyle = '#004D40';
          ctx.fill();
        }
        const imgX = cursorX + (item.boxW - item.drawW) / 2;
        const imgY = (badgeH - item.drawH) / 2;
        ctx.drawImage(item.img, imgX, imgY, item.drawW, item.drawH);
        cursorX += item.boxW + gap;
      }

      return canvas.toDataURL('image/png');
    } catch {
      sevenLogoStripCache.delete(badgeH);
      return null;
    }
  })();

  sevenLogoStripCache.set(badgeH, task);
  return task;
}
