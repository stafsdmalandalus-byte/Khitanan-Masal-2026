import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Printer, X } from 'lucide-react';
import { ALL_LOGO_VARIANTS, LOGO_REGISTRY } from './InstitutionLogo';
import { getCompactPrintLogo, getSevenLogoStripDataUrl } from '../utils/printLogos';

interface SignagePrintModalProps {
  open: boolean;
  onClose: () => void;
}

type SignageId =
  | 'toilet-female-left'
  | 'toilet-female-right'
  | 'toilet-male-right'
  | 'gift-photobooth'
  | 'toilet-general-right'
  | 'toilet-male-female-right';

type Orientation = 'landscape' | 'portrait';
type IconKind = 'female' | 'male' | 'male-female' | 'gift-photo' | 'none';
type ArrowDir = 'left' | 'right' | 'none';

interface SignageItem {
  id: SignageId;
  shortLabel: string;
  title: string;
  subtitle: string;
  accentColor: string;
  badgeBg: string;
  badgeBorder: string;
  iconKind: IconKind;
  arrow: ArrowDir;
  footerBannerText: string;
}

const SIGNAGE_ITEMS: SignageItem[] = [
  {
    id: 'toilet-female-left',
    shortLabel: '1. Toilet (P) ←',
    title: 'TOILET PEREMPUAN',
    subtitle: 'AREA KHUSUS WANITA',
    accentColor: '#BE185D',
    badgeBg: '#FDF2F8',
    badgeBorder: '#FBCFE8',
    iconKind: 'female',
    arrow: 'left',
    footerBannerText: 'ARAH KE KIRI',
  },
  {
    id: 'toilet-female-right',
    shortLabel: '2. Toilet (P) →',
    title: 'TOILET PEREMPUAN',
    subtitle: 'AREA KHUSUS WANITA',
    accentColor: '#BE185D',
    badgeBg: '#FDF2F8',
    badgeBorder: '#FBCFE8',
    iconKind: 'female',
    arrow: 'right',
    footerBannerText: 'ARAH KE KANAN',
  },
  {
    id: 'toilet-male-right',
    shortLabel: '3. Toilet (L) →',
    title: 'TOILET LAKI-LAKI',
    subtitle: 'AREA KHUSUS PRIA',
    accentColor: '#0369A1',
    badgeBg: '#F0F9FF',
    badgeBorder: '#BAE6FD',
    iconKind: 'male',
    arrow: 'right',
    footerBannerText: 'ARAH KE KANAN',
  },
  {
    id: 'gift-photobooth',
    shortLabel: '4. Bingkisan & Foto',
    title: 'RUANG PENGAMBILAN BINGKISAN & PHOTO BOOTH',
    subtitle: 'KHUSUS PESERTA KHITAN MASSAL 2026',
    accentColor: '#004D40',
    badgeBg: '#ECFDF5',
    badgeBorder: '#A7F3D0',
    iconKind: 'gift-photo',
    arrow: 'none',
    footerBannerText: 'SILAKAN MASUK · AREA BINGKISAN & FOTO PESERTA',
  },
  {
    id: 'toilet-general-right',
    shortLabel: '5. Toilet →',
    title: 'TOILET',
    subtitle: '',
    accentColor: '#004D40',
    badgeBg: '#F8FAFC',
    badgeBorder: '#CBD5E1',
    iconKind: 'none',
    arrow: 'right',
    footerBannerText: 'ARAH KE KANAN',
  },
  {
    id: 'toilet-male-female-right',
    shortLabel: '6. Toilet (L & P) →',
    title: 'TOILET LAKI-LAKI & PEREMPUAN',
    subtitle: 'AREA TOILET PRIA & WANITA',
    accentColor: '#004D40',
    badgeBg: '#F8FAFC',
    badgeBorder: '#CBD5E1',
    iconKind: 'male-female',
    arrow: 'right',
    footerBannerText: 'ARAH KE KANAN',
  },
];

function FemaleFigureSvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 96" fill="currentColor" className={className} aria-hidden="true">
      <circle cx="32" cy="14" r="9.5" />
      <path d="M22.5 27.5c-2.5 0-4.6 1.6-5.4 4l-7.2 22.8a3.6 3.6 0 0 0 6.8 2.2l5.3-16.5 2.4 8.2-7.8 20.6h8.2v21.6a4 4 0 0 0 8 0V68.8h2.4v21.6a4 4 0 0 0 8 0V68.8h8.2l-7.8-20.6 2.4-8.2 5.3 16.5a3.6 3.6 0 0 0 6.8-2.2l-7.2-22.8c-.8-2.4-2.9-4-5.4-4h-19Z" />
    </svg>
  );
}

function MaleFigureSvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 96" fill="currentColor" className={className} aria-hidden="true">
      <circle cx="32" cy="14" r="9.5" />
      <path d="M20 27.5c-3.8 0-6.8 3-6.8 6.8v23.2a3.8 3.8 0 0 0 7.6 0V38.2h2.2v51.8a4.4 4.4 0 0 0 8.8 0V61.5h.4V90a4.4 4.4 0 0 0 8.8 0V38.2h2.2v19.3a3.8 3.8 0 0 0 7.6 0V34.3c0-3.8-3-6.8-6.8-6.8H20Z" />
    </svg>
  );
}

function GiftCameraSvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 180 86" fill="none" className={className} aria-hidden="true">
      {/* Gift Box */}
      <g transform="translate(8, 6)">
        <rect x="6" y="30" width="60" height="42" rx="6" fill="#004D40" />
        <rect x="2" y="20" width="68" height="14" rx="4" fill="#0F766E" />
        <rect x="31" y="20" width="10" height="52" fill="#F2C200" />
        <rect x="2" y="25" width="68" height="5" fill="#F2C200" />
        <path
          d="M36 20C36 10 24 4 18 10C13 15 22 20 36 20ZM36 20C36 10 48 4 54 10C59 15 50 20 36 20Z"
          stroke="#D99B00"
          strokeWidth="4.5"
          fill="#FDE68A"
        />
      </g>
      {/* Divider */}
      <line x1="92" y1="14" x2="92" y2="72" stroke="#A7DDD0" strokeWidth="2.5" strokeLinecap="round" />
      {/* Camera / Photo Booth */}
      <g transform="translate(106, 12)">
        <rect x="4" y="16" width="64" height="46" rx="10" fill="#004D40" />
        <path d="M22 16L27 6H45L50 16H22Z" fill="#0F766E" />
        <circle cx="36" cy="39" r="14" fill="#FFFFFF" />
        <circle cx="36" cy="39" r="9.5" fill="#004D40" />
        <circle cx="36" cy="39" r="4.5" fill="#F2C200" />
        <circle cx="56" cy="25" r="3" fill="#F2C200" />
      </g>
    </svg>
  );
}

function DirectionArrowSvg({ direction, className }: { direction: 'left' | 'right'; className?: string }) {
  return direction === 'left' ? (
    <svg viewBox="0 0 96 52" fill="currentColor" className={className} aria-hidden="true">
      <path d="M90 21H23.5L38.8 6.4a4.5 4.5 0 0 0-6.2-6.5L5.4 25.8a4.5 4.5 0 0 0 0 6.4l27.2 25.9a4.5 4.5 0 0 0 6.2-6.5L23.5 31H90a5 5 0 0 0 0-10Z" />
    </svg>
  ) : (
    <svg viewBox="0 0 96 52" fill="currentColor" className={className} aria-hidden="true">
      <path d="M6 21h66.5L57.2 6.4a4.5 4.5 0 1 1 6.2-6.5l27.2 25.9a4.5 4.5 0 0 1 0 6.4L63.4 58.1a4.5 4.5 0 0 1-6.2-6.5L72.5 31H6a5 5 0 0 1 0-10Z" />
    </svg>
  );
}

function buildSignSvgHtml(kind: IconKind): string {
  const femalePath =
    '<circle cx="32" cy="14" r="9.5"/><path d="M22.5 27.5c-2.5 0-4.6 1.6-5.4 4l-7.2 22.8a3.6 3.6 0 0 0 6.8 2.2l5.3-16.5 2.4 8.2-7.8 20.6h8.2v21.6a4 4 0 0 0 8 0V68.8h2.4v21.6a4 4 0 0 0 8 0V68.8h8.2l-7.8-20.6 2.4-8.2 5.3 16.5a3.6 3.6 0 0 0 6.8-2.2l-7.2-22.8c-.8-2.4-2.9-4-5.4-4h-19Z"/>';
  const malePath =
    '<circle cx="32" cy="14" r="9.5"/><path d="M20 27.5c-3.8 0-6.8 3-6.8 6.8v23.2a3.8 3.8 0 0 0 7.6 0V38.2h2.2v51.8a4.4 4.4 0 0 0 8.8 0V61.5h.4V90a4.4 4.4 0 0 0 8.8 0V38.2h2.2v19.3a3.8 3.8 0 0 0 7.6 0V34.3c0-3.8-3-6.8-6.8-6.8H20Z"/>';

  if (kind === 'none') {
    return '';
  }
  if (kind === 'female') {
    return `<svg viewBox="0 0 64 96" fill="#BE185D" class="pict-single">${femalePath}</svg>`;
  }
  if (kind === 'male') {
    return `<svg viewBox="0 0 64 96" fill="#0369A1" class="pict-single">${malePath}</svg>`;
  }
  if (kind === 'male-female') {
    return `<div class="pict-dual"><svg viewBox="0 0 64 96" fill="#0369A1" class="pict-single">${malePath}</svg><span class="pict-divider"></span><svg viewBox="0 0 64 96" fill="#BE185D" class="pict-single">${femalePath}</svg></div>`;
  }
  return `<svg viewBox="0 0 180 86" fill="none" class="pict-gift">
    <g transform="translate(8, 6)">
      <rect x="6" y="30" width="60" height="42" rx="6" fill="#004D40"/>
      <rect x="2" y="20" width="68" height="14" rx="4" fill="#0F766E"/>
      <rect x="31" y="20" width="10" height="52" fill="#F2C200"/>
      <rect x="2" y="25" width="68" height="5" fill="#F2C200"/>
      <path d="M36 20C36 10 24 4 18 10C13 15 22 20 36 20ZM36 20C36 10 48 4 54 10C59 15 50 20 36 20Z" stroke="#D99B00" stroke-width="4.5" fill="#FDE68A"/>
    </g>
    <line x1="92" y1="14" x2="92" y2="72" stroke="#A7DDD0" stroke-width="2.5" stroke-linecap="round"/>
    <g transform="translate(106, 12)">
      <rect x="4" y="16" width="64" height="46" rx="10" fill="#004D40"/>
      <path d="M22 16L27 6H45L50 16H22Z" fill="#0F766E"/>
      <circle cx="36" cy="39" r="14" fill="#FFFFFF"/>
      <circle cx="36" cy="39" r="9.5" fill="#004D40"/>
      <circle cx="36" cy="39" r="4.5" fill="#F2C200"/>
      <circle cx="56" cy="25" r="3" fill="#F2C200"/>
    </g>
  </svg>`;
}

function buildArrowSvgHtml(dir: 'left' | 'right'): string {
  return dir === 'left'
    ? '<svg viewBox="0 0 96 52" fill="#F2C200" class="arrow-svg"><path d="M90 21H23.5L38.8 6.4a4.5 4.5 0 0 0-6.2-6.5L5.4 25.8a4.5 4.5 0 0 0 0 6.4l27.2 25.9a4.5 4.5 0 0 0 6.2-6.5L23.5 31H90a5 5 0 0 0 0-10Z"/></svg>'
    : '<svg viewBox="0 0 96 52" fill="#F2C200" class="arrow-svg"><path d="M6 21h66.5L57.2 6.4a4.5 4.5 0 1 1 6.2-6.5l27.2 25.9a4.5 4.5 0 0 1 0 6.4L63.4 58.1a4.5 4.5 0 0 1-6.2-6.5L72.5 31H6a5 5 0 0 1 0-10Z"/></svg>';
}

export function SignagePrintModal({ open, onClose }: SignagePrintModalProps) {
  const [orientation, setOrientation] = useState<Orientation>('landscape');
  const [selectedFilter, setSelectedFilter] = useState<'all' | SignageId>('all');
  const [sevenStripUrl, setSevenStripUrl] = useState<string | null>(null);
  const [compactMap, setCompactMap] = useState<Record<string, string>>({});
  const [logosReady, setLogosReady] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLogosReady(false);

    (async () => {
      const strip = await getSevenLogoStripDataUrl(144);
      let fallbackMap: Record<string, string> = {};
      if (!strip) {
        const entries = await Promise.all(
          ALL_LOGO_VARIANTS.map(async (variant) => {
            const compact = await getCompactPrintLogo(LOGO_REGISTRY[variant].src, 140);
            return [variant, compact] as const;
          })
        );
        fallbackMap = Object.fromEntries(entries);
      }

      if (!cancelled) {
        setSevenStripUrl(strip);
        setCompactMap(fallbackMap);
        setLogosReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open]);

  const visibleSigns = useMemo(
    () =>
      selectedFilter === 'all'
        ? SIGNAGE_ITEMS
        : SIGNAGE_ITEMS.filter((item) => item.id === selectedFilter),
    [selectedFilter]
  );

  const handlePrint = () => {
    if (visibleSigns.length === 0 || !logosReady) return;

    try {
      const origin = window.location.origin;
      const escapeHtml = (value: string) =>
        value
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');

      let headerLogoHtml = '';
      if (sevenStripUrl) {
        headerLogoHtml = `<img class="strip-img" src="${escapeHtml(sevenStripUrl)}" alt="7 Logo Lembaga" />`;
      } else {
        const boxes = ALL_LOGO_VARIANTS.map((variant) => {
          const meta = LOGO_REGISTRY[variant];
          const rawSrc = compactMap[variant] || meta.src;
          const resolvedSrc = rawSrc.startsWith('data:') ? rawSrc : `${origin}${rawSrc}`;
          return `<span class="logo-box ${meta.needsDarkBg ? 'dark' : ''}"><img src="${escapeHtml(resolvedSrc)}" alt="${escapeHtml(meta.alt)}" /></span>`;
        }).join('');
        headerLogoHtml = `<div class="logo-row">${boxes}</div>`;
      }

      const pagesHtml = visibleSigns
        .map((sign) => {
          const bannerInner =
            sign.arrow === 'left'
              ? `${buildArrowSvgHtml('left')}<span class="banner-text">${escapeHtml(sign.footerBannerText)}</span>`
              : sign.arrow === 'right'
                ? `<span class="banner-text">${escapeHtml(sign.footerBannerText)}</span>${buildArrowSvgHtml('right')}`
                : `<span class="banner-text">${escapeHtml(sign.footerBannerText)}</span>`;

          const titleClass =
            sign.id === 'gift-photobooth' || sign.id === 'toilet-male-female-right'
              ? 'sign-title sign-title-long'
              : sign.iconKind === 'none'
                ? 'sign-title sign-title-jumbo'
                : 'sign-title';

          const badgeBlock =
            sign.iconKind !== 'none'
              ? `<div class="pict-badge" style="background:${sign.badgeBg}; border-color:${sign.badgeBorder};">
                  ${buildSignSvgHtml(sign.iconKind)}
                </div>`
              : '';

          const subtitleOrBar = sign.subtitle
            ? `<p class="sign-subtitle">${escapeHtml(sign.subtitle)}</p>`
            : '<div class="jumbo-accent"></div>';

          return `
            <div class="sheet">
              <div class="poster-frame">
                <div class="top-bar"><span class="bar-g"></span><span class="bar-y"></span></div>

                <div class="poster-header">
                  ${headerLogoHtml}
                  <div class="event-kicker">KHITAN MASSAL 2026 · PESANTREN AL-ANDALUS PUTRI &amp; PEMDES BALEKAMBANG</div>
                </div>

                <div class="poster-main">
                  ${badgeBlock}
                  <h1 class="${titleClass}" style="color:${sign.accentColor};">${escapeHtml(sign.title)}</h1>
                  ${subtitleOrBar}
                </div>

                <div class="poster-banner">
                  ${bannerInner}
                </div>

                <div class="poster-footer">
                  <span>Senin, 28 Desember 2026</span>
                  <span>·</span>
                  <span>Panitia Khitan Massal 2026</span>
                </div>
              </div>
            </div>
          `;
        })
        .join('');

      const isLandscape = orientation === 'landscape';
      const pageHeight = isLandscape ? '194mm' : '281mm';
      const titleFont = isLandscape ? '48px' : '42px';
      const titleLongFont = isLandscape ? '34px' : '30px';

      const htmlDoc = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Papan Petunjuk A4 Khitan Massal 2026</title>
<style>
  @page { size: A4 ${orientation}; margin: 8mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  html, body { margin: 0; padding: 0; background: #ffffff; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #0F172A; }
  .sheet { width: 100%; height: ${pageHeight}; break-after: page; page-break-after: always; }
  .sheet:last-child { break-after: auto; page-break-after: auto; }
  .poster-frame { display: flex; flex-direction: column; width: 100%; height: 100%; border: 3px solid #004D40; border-radius: 16px; overflow: hidden; background: #ffffff; }
  .top-bar { display: flex; width: 100%; height: 10px; flex-shrink: 0; }
  .bar-g { width: 75%; height: 100%; background: #004D40; }
  .bar-y { width: 25%; height: 100%; background: #F2C200; }
  .poster-header { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 14px 20px 12px; background: #F2F9F6; border-bottom: 2px solid #CBE5DD; text-align: center; flex-shrink: 0; }
  .strip-img { height: ${isLandscape ? '48px' : '40px'}; width: auto; max-width: 100%; object-fit: contain; display: block; }
  .logo-row { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
  .logo-box { display: inline-flex; align-items: center; justify-content: center; height: 42px; padding: 4px 6px; border-radius: 8px; border: 1px solid #CBE5DD; background: #ffffff; }
  .logo-box.dark { background: #004D40; border-color: #004D40; }
  .logo-box img { height: 32px; width: auto; object-fit: contain; display: block; }
  .event-kicker { font-size: 11px; font-weight: 800; letter-spacing: 0.1em; color: #0F5132; text-transform: uppercase; }
  .poster-main { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 18px 28px; text-align: center; gap: ${isLandscape ? '14px' : '22px'}; }
  .pict-badge { display: inline-flex; align-items: center; justify-content: center; padding: ${isLandscape ? '18px 34px' : '24px 42px'}; border-radius: 24px; border: 3px solid; }
  .pict-single { height: ${isLandscape ? '125px' : '165px'}; width: auto; display: block; }
  .pict-dual { display: flex; align-items: center; justify-content: center; gap: ${isLandscape ? '24px' : '28px'}; }
  .pict-divider { width: 3px; height: ${isLandscape ? '100px' : '132px'}; border-radius: 999px; background: #CBD5E1; flex-shrink: 0; }
  .pict-gift { height: ${isLandscape ? '120px' : '150px'}; width: auto; display: block; }
  .sign-title { margin: 0; font-size: ${titleFont}; line-height: 1.08; font-weight: 900; letter-spacing: 0.02em; text-transform: uppercase; max-width: 94%; }
  .sign-title-long { font-size: ${titleLongFont}; line-height: 1.18; }
  .sign-title-jumbo { font-size: ${isLandscape ? '128px' : '108px'}; line-height: 1; letter-spacing: 0.06em; }
  .jumbo-accent { width: 160px; height: 7px; border-radius: 999px; background: #F2C200; margin-top: 6px; }
  .sign-subtitle { margin: 0; font-size: ${isLandscape ? '17px' : '19px'}; font-weight: 800; letter-spacing: 0.14em; color: #475569; text-transform: uppercase; }
  .poster-banner { display: flex; align-items: center; justify-content: center; gap: 24px; margin: 0 24px 16px; padding: ${isLandscape ? '16px 28px' : '22px 24px'}; border-radius: 16px; background: #004D40; color: #FFFFFF; flex-shrink: 0; }
  .arrow-svg { height: ${isLandscape ? '48px' : '44px'}; width: auto; flex-shrink: 0; display: block; }
  .banner-text { font-size: ${isLandscape ? '28px' : '24px'}; font-weight: 900; letter-spacing: 0.08em; text-transform: uppercase; color: #FFFFFF; text-align: center; }
  .poster-footer { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 9px 16px; background: #F8FAFC; border-top: 1px solid #E2E8F0; font-size: 11px; font-weight: 700; color: #64748B; flex-shrink: 0; }
</style>
</head>
<body>${pagesHtml}</body>
</html>`;

      const existingFrame = document.getElementById('signage-print-frame');
      if (existingFrame) existingFrame.remove();

      const iframe = document.createElement('iframe');
      iframe.id = 'signage-print-frame';
      iframe.style.position = 'fixed';
      iframe.style.left = '-9999px';
      iframe.style.top = '0';
      iframe.style.width = isLandscape ? '1122px' : '794px';
      iframe.style.height = '1px';
      iframe.style.border = '0';
      iframe.style.pointerEvents = 'none';
      document.body.appendChild(iframe);

      let printed = false;
      const triggerPrint = () => {
        if (printed) return;
        printed = true;
        try {
          const win = iframe.contentWindow;
          if (!win) {
            iframe.remove();
            window.print();
            return;
          }
          win.focus();
          win.print();
          window.setTimeout(() => iframe.remove(), 60_000);
        } catch {
          iframe.remove();
          window.print();
        }
      };

      iframe.onload = () => window.setTimeout(triggerPrint, 60);
      iframe.srcdoc = htmlDoc;
    } catch {
      window.print();
    }
  };

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-900/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signage-print-title"
    >
      {/* Interactive Modal Toolbar */}
      <div className="shrink-0 border-b border-[#CBE5DD] bg-white px-4 py-3 shadow-sm sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="signage-print-title" className="text-sm font-extrabold text-[#004D40] sm:text-base">
              Cetak Papan Petunjuk Arah &amp; Ruangan (Ukuran A4)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={visibleSigns.length === 0 || !logosReady}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#004D40] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00382F] disabled:opacity-50 whitespace-nowrap"
            >
              {logosReady ? (
                <Printer className="h-4 w-4 text-[#F2C200]" />
              ) : (
                <Loader2 className="h-4 w-4 animate-spin text-[#F2C200]" />
              )}
              {logosReady
                ? `Cetak / Simpan PDF (${visibleSigns.length} Lembar A4)`
                : 'Menyiapkan cetak...'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau cetak papan petunjuk"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Sign Filter & A4 Orientation Switch */}
        <div className="mx-auto mt-3 flex max-w-6xl flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Pilih papan petunjuk">
            <button
              type="button"
              onClick={() => setSelectedFilter('all')}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap transition-colors ${
                selectedFilter === 'all'
                  ? 'bg-[#004D40] text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              Semua ({SIGNAGE_ITEMS.length})
            </button>
            {SIGNAGE_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedFilter(item.id)}
                className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                  selectedFilter === item.id
                    ? 'bg-[#004D40] text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {item.shortLabel}
              </button>
            ))}
          </div>

          <div
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5"
            role="group"
            aria-label="Orientasi kertas A4"
          >
            <button
              type="button"
              onClick={() => setOrientation('landscape')}
              className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                orientation === 'landscape'
                  ? 'bg-white text-[#004D40] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              A4 Landscape
            </button>
            <button
              type="button"
              onClick={() => setOrientation('portrait')}
              className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                orientation === 'portrait'
                  ? 'bg-white text-[#004D40] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              A4 Portrait
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable A4 Sheets Preview */}
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        {!logosReady ? (
          <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
            <Loader2 className="h-7 w-7 animate-spin text-[#004D40]" />
            <p className="mt-3 text-sm font-bold text-slate-800">Menyiapkan papan petunjuk...</p>
          </div>
        ) : (
          <div className="mx-auto space-y-8">
            {visibleSigns.map((sign, idx) => (
              <div key={sign.id} className="mx-auto flex flex-col items-center">
                <p className="mb-2 text-xs font-semibold text-slate-200">
                  Lembar {idx + 1} dari {visibleSigns.length} · A4{' '}
                  {orientation === 'landscape' ? 'Landscape (297×210 mm)' : 'Portrait (210×297 mm)'}
                </p>

                {/* Scaled A4 Sheet Card */}
                <div
                  className={`flex w-full flex-col overflow-hidden rounded-2xl border-[3px] border-[#004D40] bg-white shadow-2xl ${
                    orientation === 'landscape'
                      ? 'max-w-[960px] aspect-[297/210]'
                      : 'max-w-[680px] aspect-[210/297]'
                  }`}
                >
                  {/* Official Two-Tone Top Bar */}
                  <div className="flex h-2.5 w-full shrink-0">
                    <div className="h-full w-3/4 bg-[#004D40]" />
                    <div className="h-full w-1/4 bg-[#F2C200]" />
                  </div>

                  {/* Header with All 7 Official Logos */}
                  <div className="flex shrink-0 flex-col items-center gap-2 border-b-2 border-[#CBE5DD] bg-[#F2F9F6] px-5 py-3 text-center">
                    {sevenStripUrl ? (
                      <img
                        src={sevenStripUrl}
                        alt="7 Logo Lembaga Penyelenggara & Mitra"
                        className={`w-auto max-w-full object-contain ${
                          orientation === 'landscape' ? 'h-11 sm:h-12' : 'h-9 sm:h-10'
                        }`}
                      />
                    ) : (
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {ALL_LOGO_VARIANTS.map((variant) => {
                          const meta = LOGO_REGISTRY[variant];
                          return (
                            <span
                              key={variant}
                              className={`inline-flex h-10 items-center justify-center rounded-lg border px-1.5 ${
                                meta.needsDarkBg
                                  ? 'border-[#004D40] bg-[#004D40]'
                                  : 'border-[#CBE5DD] bg-white'
                              }`}
                            >
                              <img
                                src={compactMap[variant] || meta.src}
                                alt={meta.alt}
                                className="h-7 w-auto object-contain"
                              />
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <p className="text-[10px] font-extrabold tracking-[0.1em] text-[#0F5132] uppercase sm:text-[11px]">
                      KHITAN MASSAL 2026 · PESANTREN AL-ANDALUS PUTRI &amp; PEMDES BALEKAMBANG
                    </p>
                  </div>

                  {/* Center High-Visibility Wayfinding Body */}
                  <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-4 text-center sm:gap-4">
                    {sign.iconKind !== 'none' && (
                      <div
                        className="inline-flex items-center justify-center rounded-3xl border-[3px] px-7 py-4 sm:px-9 sm:py-5"
                        style={{
                          backgroundColor: sign.badgeBg,
                          borderColor: sign.badgeBorder,
                        }}
                      >
                        {sign.iconKind === 'female' && (
                          <FemaleFigureSvg
                            className={`w-auto text-[#BE185D] ${
                              orientation === 'landscape' ? 'h-24 sm:h-28' : 'h-32 sm:h-40'
                            }`}
                          />
                        )}
                        {sign.iconKind === 'male' && (
                          <MaleFigureSvg
                            className={`w-auto text-[#0369A1] ${
                              orientation === 'landscape' ? 'h-24 sm:h-28' : 'h-32 sm:h-40'
                            }`}
                          />
                        )}
                        {sign.iconKind === 'male-female' && (
                          <div className="flex items-center justify-center gap-5 sm:gap-7">
                            <MaleFigureSvg
                              className={`w-auto text-[#0369A1] ${
                                orientation === 'landscape' ? 'h-24 sm:h-28' : 'h-32 sm:h-40'
                              }`}
                            />
                            <span
                              className={`w-[3px] rounded-full bg-slate-300 ${
                                orientation === 'landscape' ? 'h-20 sm:h-24' : 'h-28 sm:h-34'
                              }`}
                            />
                            <FemaleFigureSvg
                              className={`w-auto text-[#BE185D] ${
                                orientation === 'landscape' ? 'h-24 sm:h-28' : 'h-32 sm:h-40'
                              }`}
                            />
                          </div>
                        )}
                        {sign.iconKind === 'gift-photo' && (
                          <GiftCameraSvg
                            className={`w-auto ${
                              orientation === 'landscape' ? 'h-24 sm:h-28' : 'h-28 sm:h-36'
                            }`}
                          />
                        )}
                      </div>
                    )}

                    <h3
                      className={`font-black uppercase ${
                        sign.iconKind === 'none'
                          ? orientation === 'landscape'
                            ? 'text-6xl leading-none tracking-[0.06em] sm:text-[110px]'
                            : 'text-5xl leading-none tracking-[0.06em] sm:text-[92px]'
                          : sign.id === 'gift-photobooth' || sign.id === 'toilet-male-female-right'
                            ? orientation === 'landscape'
                              ? 'max-w-3xl text-xl leading-[1.08] tracking-wide sm:text-3xl'
                              : 'text-xl leading-[1.08] tracking-wide sm:text-[28px]'
                            : orientation === 'landscape'
                              ? 'text-2xl leading-[1.08] tracking-wide sm:text-[42px]'
                              : 'text-2xl leading-[1.08] tracking-wide sm:text-[38px]'
                      }`}
                      style={{ color: sign.accentColor }}
                    >
                      {sign.title}
                    </h3>

                    {sign.subtitle ? (
                      <p className="text-xs font-extrabold tracking-[0.14em] text-slate-600 uppercase sm:text-base">
                        {sign.subtitle}
                      </p>
                    ) : (
                      <div className="mt-1 h-1.5 w-36 rounded-full bg-[#F2C200]" />
                    )}
                  </div>

                  {/* Bold Directional / Area Banner */}
                  <div className="mx-5 mb-3.5 flex shrink-0 items-center justify-center gap-5 rounded-2xl bg-[#004D40] px-6 py-3.5 text-white sm:gap-7 sm:py-4">
                    {sign.arrow === 'left' && (
                      <DirectionArrowSvg
                        direction="left"
                        className="h-9 w-auto shrink-0 text-[#F2C200] sm:h-11"
                      />
                    )}
                    <span className="text-center text-lg font-black tracking-[0.08em] uppercase sm:text-2xl">
                      {sign.footerBannerText}
                    </span>
                    {sign.arrow === 'right' && (
                      <DirectionArrowSvg
                        direction="right"
                        className="h-9 w-auto shrink-0 text-[#F2C200] sm:h-11"
                      />
                    )}
                  </div>

                  {/* Clean Event Footer */}
                  <div className="flex shrink-0 items-center justify-center gap-2.5 border-t border-slate-200 bg-slate-50 px-4 py-2 text-[10px] font-bold text-slate-500 sm:text-[11px]">
                    <span>Senin, 28 Desember 2026</span>
                    <span aria-hidden="true">·</span>
                    <span>Panitia Khitan Massal 2026</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
