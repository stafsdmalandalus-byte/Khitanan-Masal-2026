import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Printer, RotateCcw, X } from 'lucide-react';
import { LOGO_AL_ANDALUS, formatQueueNumber } from '../utils/helpers';
import { ALL_LOGO_VARIANTS, LOGO_REGISTRY } from './InstitutionLogo';
import { getCompactPrintLogo, getSevenLogoStripDataUrl } from '../utils/printLogos';

interface QueueCardPrintModalProps {
  open: boolean;
  onClose: () => void;
}

type LogoMode = 'single' | 'all';

const CARDS_PER_SHEET = 15; // 3 columns x 5 rows on A4 Portrait
const DEFAULT_START = 1;
const DEFAULT_END = 120;

export function QueueCardPrintModal({ open, onClose }: QueueCardPrintModalProps) {
  const [startNum, setStartNum] = useState<number>(DEFAULT_START);
  const [endNum, setEndNum] = useState<number>(DEFAULT_END);
  const [logoMode, setLogoMode] = useState<LogoMode>('all');
  const [sevenStripUrl, setSevenStripUrl] = useState<string | null>(null);
  const [compactSingleLogo, setCompactSingleLogo] = useState<string>(LOGO_AL_ANDALUS);
  const [compactMap, setCompactMap] = useState<Record<string, string>>({});
  const [logosReady, setLogosReady] = useState(false);

  useEffect(() => {
    if (!open) return;
    document.body.classList.add('printing-queue-cards-modal');

    let cancelled = false;
    setLogosReady(false);

    (async () => {
      const [strip, single] = await Promise.all([
        getSevenLogoStripDataUrl(),
        getCompactPrintLogo(LOGO_AL_ANDALUS, 128),
      ]);

      let fallbackMap: Record<string, string> = {};
      if (!strip) {
        const entries = await Promise.all(
          ALL_LOGO_VARIANTS.map(async (variant) => {
            const src = LOGO_REGISTRY[variant].src;
            const compact = await getCompactPrintLogo(src, 96);
            return [variant, compact] as const;
          })
        );
        fallbackMap = Object.fromEntries(entries);
      }

      if (!cancelled) {
        setSevenStripUrl(strip);
        setCompactSingleLogo(single);
        setCompactMap(fallbackMap);
        setLogosReady(true);
      }
    })();

    return () => {
      cancelled = true;
      document.body.classList.remove('printing-queue-cards-modal');
    };
  }, [open]);

  const safeRange = useMemo(() => {
    const minVal = Math.max(1, Math.min(999, Math.floor(startNum) || 1));
    const maxVal = Math.max(minVal, Math.min(999, Math.floor(endNum) || minVal));
    // Cap at 300 cards per print batch to keep preview snappy
    const cappedMax = Math.min(maxVal, minVal + 299);
    const numbers: number[] = [];
    for (let n = minVal; n <= cappedMax; n++) {
      numbers.push(n);
    }
    return { minVal, maxVal: cappedMax, numbers };
  }, [startNum, endNum]);

  const sheets = useMemo(() => {
    const pages: (number | null)[][] = [];
    for (let i = 0; i < safeRange.numbers.length; i += CARDS_PER_SHEET) {
      const slice: (number | null)[] = safeRange.numbers.slice(i, i + CARDS_PER_SHEET);
      while (slice.length < CARDS_PER_SHEET) {
        slice.push(null);
      }
      pages.push(slice);
    }
    return pages;
  }, [safeRange.numbers]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="queue-print-root fixed inset-0 z-50 flex flex-col bg-slate-900/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="queue-print-title"
    >
      {/* Dynamic A4 Portrait Page Rule while this modal is open */}
      <style>{`@media print { @page { size: A4 portrait; margin: 7mm; } }`}</style>

      {/* Interactive Toolbar (automatically hidden on print) */}
      <div className="queue-print-toolbar shrink-0 border-b border-[#CBE5DD] bg-white px-4 py-3 shadow-sm sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="queue-print-title" className="text-sm font-extrabold text-[#004D40] sm:text-base">
              Cetak Kartu Nomor Antrean (A4 · 15 Kartu/Lembar)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={sheets.length === 0 || !logosReady}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#004D40] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00382F] disabled:opacity-50 whitespace-nowrap"
            >
              {logosReady ? (
                <Printer className="h-4 w-4 text-[#F2C200]" />
              ) : (
                <Loader2 className="h-4 w-4 animate-spin text-[#F2C200]" />
              )}
              {logosReady
                ? `Cetak / Simpan PDF (${sheets.length} Lembar A4)`
                : 'Menyiapkan cetak...'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau cetak kartu antrean"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Range & Logo Mode Controls */}
        <div className="mx-auto mt-3 flex max-w-5xl flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs">
          <div className="flex items-center gap-2">
            <label htmlFor="queue-range-start" className="font-semibold text-slate-600">
              Dari No:
            </label>
            <input
              id="queue-range-start"
              type="number"
              min={1}
              max={999}
              value={startNum}
              onChange={(e) => setStartNum(Number(e.target.value))}
              className="min-h-[34px] w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-bold text-slate-900 tabular-nums focus:border-[#004D40] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="queue-range-end" className="font-semibold text-slate-600">
              Sampai No:
            </label>
            <input
              id="queue-range-end"
              type="number"
              min={1}
              max={999}
              value={endNum}
              onChange={(e) => setEndNum(Number(e.target.value))}
              className="min-h-[34px] w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-bold text-slate-900 tabular-nums focus:border-[#004D40] focus:bg-white focus:outline-none"
            />
          </div>

          {(startNum !== DEFAULT_START || endNum !== DEFAULT_END) && (
            <button
              type="button"
              onClick={() => {
                setStartNum(DEFAULT_START);
                setEndNum(DEFAULT_END);
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset 1–120
            </button>
          )}

          {/* Logo Mode Segmented Switch */}
          <div
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5"
            role="group"
            aria-label="Pilihan tampilan logo kartu"
          >
            <button
              type="button"
              onClick={() => setLogoMode('single')}
              className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                logoMode === 'single'
                  ? 'bg-white text-[#004D40] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              1 Logo
            </button>
            <button
              type="button"
              onClick={() => setLogoMode('all')}
              className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                logoMode === 'all'
                  ? 'bg-white text-[#004D40] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              7 Logo Lengkap
            </button>
          </div>

          <span className="ml-auto font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
            Total {safeRange.numbers.length} kartu · {sheets.length} lembar A4 (3×5)
          </span>
        </div>
      </div>

      {/* Scrollable A4 Portrait Sheets Preview */}
      <div className="queue-print-scroll flex-1 overflow-auto p-4 sm:p-6">
        {!logosReady ? (
          <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
            <Loader2 className="h-7 w-7 animate-spin text-[#004D40]" />
            <p className="mt-3 text-sm font-bold text-slate-800">Menyiapkan kartu antrean...</p>
          </div>
        ) : (
          <div className="queue-print-list mx-auto space-y-6">
            {sheets.map((cards, pageIdx) => (
              <div
                key={pageIdx}
                className="queue-sheet-page mx-auto rounded-xl border border-slate-300 bg-white p-6 shadow-xl print:p-0"
              >
                <div className="queue-print-toolbar mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                  <span>
                    Lembar {pageIdx + 1} dari {sheets.length} (A4 Portrait · 3×5)
                  </span>
                  <span>Potong mengikuti garis putus-putus</span>
                </div>

                {/* 3x5 Grid with shared dashed cutting borders */}
                <div className="queue-card-grid grid grid-cols-3 border-t border-l border-dashed border-slate-400">
                  {cards.map((num, slotIdx) => (
                    <div
                      key={slotIdx}
                      className="queue-card-cell relative flex flex-col items-center justify-between overflow-hidden border-r border-b border-dashed border-slate-400 bg-white px-2 pt-2.5 pb-2.5 text-center"
                    >
                      {num !== null ? (
                        <>
                          {/* Official 2-tone top bar */}
                          <div className="absolute inset-x-0 top-0 flex h-[3.5px]">
                            <div className="h-full w-3/4 bg-[#004D40]" />
                            <div className="h-full w-1/4 bg-[#F2C200]" />
                          </div>

                          {/* Top Logo(s) + Event Title */}
                          <div className="mt-1 flex w-full flex-col items-center gap-1">
                            {logoMode === 'single' ? (
                              <img
                                src={compactSingleLogo}
                                alt="Al-Andalus"
                                className="h-8 w-8 object-contain"
                              />
                            ) : sevenStripUrl ? (
                              <img
                                src={sevenStripUrl}
                                alt="7 Logo Lembaga Penyelenggara & Mitra"
                                className="h-[20px] w-auto max-w-full object-contain"
                              />
                            ) : (
                              <div className="flex w-full flex-nowrap items-center justify-center gap-[3px]">
                                {ALL_LOGO_VARIANTS.map((variant) => {
                                  const meta = LOGO_REGISTRY[variant];
                                  return (
                                    <div
                                      key={variant}
                                      className={`flex h-[20px] shrink-0 items-center justify-center rounded-[4px] ${
                                        meta.needsDarkBg
                                          ? 'bg-[#004D40] px-[3px]'
                                          : 'bg-white px-[1.5px]'
                                      }`}
                                    >
                                      <img
                                        src={compactMap[variant] || meta.src}
                                        alt={meta.alt}
                                        className="h-[16px] w-auto max-w-[23px] object-contain"
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            <p className="text-[10px] leading-tight font-extrabold tracking-wider text-[#004D40] uppercase">
                              KHITAN MASSAL 2026
                            </p>
                          </div>

                          {/* Large Queue Number */}
                          <div className="my-auto flex flex-col items-center justify-center py-0.5">
                            <span className="text-[8px] font-bold tracking-[0.18em] text-slate-500 uppercase">
                              Nomor Antrean
                            </span>
                            <span className="mt-0.5 font-mono text-[48px] leading-none font-extrabold tracking-tight text-[#004D40] tabular-nums">
                              {formatQueueNumber(num)}
                            </span>
                          </div>

                          <div className="h-[2px] w-10 rounded-full bg-[#F2C200]" />
                        </>
                      ) : (
                        <div className="h-full w-full" />
                      )}
                    </div>
                  ))}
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
