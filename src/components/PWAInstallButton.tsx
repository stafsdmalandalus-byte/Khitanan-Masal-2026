import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({ compact = false, className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        title="Pasang sebagai aplikasi layar penuh (tanpa bar browser)"
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-[#004D40] transition-colors hover:bg-emerald-100 whitespace-nowrap ${
          compact ? 'h-9 px-2.5' : 'min-h-[40px]'
        } ${className}`}
      >
        <Download className="h-4 w-4 shrink-0 text-[#0F5132]" />
        <span className={compact ? 'hidden sm:inline' : ''}>Install Aplikasi</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Cara pasang sebagai aplikasi layar penuh di iPhone/iPad"
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-[#004D40] transition-colors hover:bg-emerald-100 whitespace-nowrap ${
            compact ? 'h-9 px-2.5' : 'min-h-[40px]'
          } ${className}`}
        >
          <Smartphone className="h-4 w-4 shrink-0 text-[#0F5132]" />
          <span className={compact ? 'hidden sm:inline' : ''}>Pasang Aplikasi</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#CBE5DD] bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 bg-[#F2F9F5] px-5 py-3.5">
                <h3 id="ios-install-title" className="text-sm font-extrabold text-[#004D40]">
                  Pasang Aplikasi Layar Penuh (iPhone/iPad)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3 p-5 text-sm text-slate-700">
                <p className="text-xs leading-relaxed text-slate-500">
                  Agar aplikasi terbuka penuh tanpa bilah alamat Safari:
                </p>
                <ol className="space-y-2.5 text-xs leading-relaxed">
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#004D40] text-[11px] font-bold text-white">
                      1
                    </span>
                    <span>
                      Ketuk ikon <strong className="inline-flex items-center gap-1 text-[#004D40]"><Share className="h-3.5 w-3.5" /> Bagikan (Share)</strong> di toolbar Safari.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#004D40] text-[11px] font-bold text-white">
                      2
                    </span>
                    <span>
                      Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong> (<em>Add to Home Screen</em>).
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#004D40] text-[11px] font-bold text-white">
                      3
                    </span>
                    <span>
                      Buka aplikasi dari ikon <strong>Khitan 2026</strong> di layar utama HP Anda.
                    </span>
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="mt-2 flex min-h-[42px] w-full items-center justify-center rounded-xl bg-[#004D40] px-4 py-2 text-xs font-bold text-white hover:bg-[#00382F]"
                >
                  Mengerti
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-500 px-3.5 py-2 text-xs font-bold text-white shadow-lg"
    >
      <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
      Mode Offline — Menampilkan data tersimpan
    </div>
  );
}
