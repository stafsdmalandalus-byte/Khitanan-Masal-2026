import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Maximize2,
  Minimize2,
  Stethoscope,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  fetchMonitorStats,
  isSupabaseEnabled,
  subscribePesertaRealtime,
} from '../api/dataService';
import type { MonitorStats } from '../types';
import { announceQueueCall, playMonitorChime } from '../utils/audio';
import { getCachedMonitorStats } from '../utils/cache';
import { formatQueueNumber } from '../utils/helpers';
import { AllLogosStrip } from './InstitutionLogo';
import { useToast } from './ToastProvider';

function getWibClock() {
  const now = new Date();
  const time = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .format(now)
    .replace(/\./g, ':');

  const date = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  return { time, date };
}

export function LiveMonitorPage() {
  const { showToast } = useToast();
  const [stats, setStats] = useState<MonitorStats | null>(() => getCachedMonitorStats());
  const [loading, setLoading] = useState<boolean>(() => getCachedMonitorStats() === null);
  const [error, setError] = useState<string | null>(null);
  const [clock, setClock] = useState(getWibClock);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  const soundEnabledRef = useRef(false);
  const knownActiveKeysRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };

    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  const toggleFullscreen = async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    try {
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
        if (rootEl.requestFullscreen) {
          await rootEl.requestFullscreen();
        } else if (rootEl.webkitRequestFullscreen) {
          await rootEl.webkitRequestFullscreen();
        } else {
          showToast({
            type: 'info',
            title: 'Gunakan tombol F11',
            message: 'Browser perangkat ini membatasi layar penuh otomatis. Tekan F11 pada keyboard.',
          });
        }
      } else if (doc.exitFullscreen) {
        await doc.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      }
    } catch {
      showToast({
        type: 'info',
        title: 'Tidak dapat membuka layar penuh otomatis',
        message: 'Silakan tekan tombol F11 di keyboard untuk masuk/keluar mode layar penuh.',
      });
    }
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEnabledRef.current = next;
    if (next) {
      playMonitorChime();
    }
  };

  const loadMonitorData = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    try {
      const result = await fetchMonitorStats();

      const currentKeys = new Set(
        result.sedangDitangani.map((item) => `${item.noUrut}-${item.namaAnak}`)
      );

      if (knownActiveKeysRef.current !== null && soundEnabledRef.current) {
        const newlyCalled = result.sedangDitangani.filter(
          (item) => !knownActiveKeysRef.current!.has(`${item.noUrut}-${item.namaAnak}`)
        );
        if (newlyCalled.length > 0) {
          const target = newlyCalled[0];
          announceQueueCall(formatQueueNumber(target.noUrut), target.namaAnak);
        }
      }

      knownActiveKeysRef.current = currentKeys;
      setStats(result);
      setError(null);
      setLastUpdated(getWibClock().time);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui data monitor.');
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMonitorData(stats === null);

    // Real-time instant push via Supabase when enabled (<1s TV updates)
    const unsubscribe = subscribePesertaRealtime(() => {
      loadMonitorData(false);
    });

    const pollMs = isSupabaseEnabled ? 30000 : 12000;
    const pollInterval = window.setInterval(() => {
      loadMonitorData(false);
    }, pollMs);

    const clockInterval = window.setInterval(() => {
      setClock(getWibClock());
    }, 1000);

    return () => {
      unsubscribe();
      window.clearInterval(pollInterval);
      window.clearInterval(clockInterval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadMonitorData]);

  const total = stats?.total ?? 0;
  const hadir = stats?.hadir ?? 0;
  const selesai = stats?.selesai ?? 0;
  const progressPct = hadir > 0 ? Math.min(100, Math.round((selesai / hadir) * 100)) : 0;
  const sedangDitangani = stats?.sedangDitangani ?? [];
  const antreanBerikutnya = (stats?.antreanBerikutnya ?? []).slice(0, 5);
  const lastQueueFormatted = formatQueueNumber(stats?.noUrutTerakhir);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900 lg:h-screen lg:overflow-hidden">
      {/* Compact Single-Screen Smart TV Header: Focused Title Top + 6 Aligned Logos Bar */}
      <header className="shrink-0 border-b-4 border-[#D97706] bg-[#064E3B] px-4 py-2.5 text-white shadow-sm lg:px-7 lg:py-3">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3">
          {/* Left/Main: Focused Event Title & Organizer */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-950/80 px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-emerald-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                LIVE
              </span>
              <h1 className="text-lg font-extrabold tracking-tight text-white sm:text-2xl lg:text-[28px] xl:text-3xl leading-tight">
                LIVE MONITOR ANTREAN KHITAN MASSAL 2026
              </h1>
            </div>
            <p className="mt-0.5 truncate text-[11px] font-medium text-emerald-100 sm:text-xs lg:text-sm">
              Diselenggarakan oleh <span className="font-bold text-amber-300">Pesantren Islam Internasional Al-Andalus Putri</span>{' '}
              bekerja sama dengan Pemerintah Desa Balekambang, Yayasan Islam Al-Furqon Magelang &amp; Mitra · Senin, 28 Desember 2026
            </p>
          </div>

          {/* Right: Controls + Real-Time WIB Clock */}
          <div className="flex shrink-0 items-center gap-2.5 lg:gap-3.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleSound}
                title={
                  soundEnabled
                    ? 'Matikan suara panggilan antrean'
                    : 'Aktifkan chime & suara panggilan antrean'
                }
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                  soundEnabled
                    ? 'bg-amber-400 text-[#064E3B] hover:bg-amber-300'
                    : 'bg-emerald-950/75 text-emerald-100 ring-1 ring-emerald-700/70 hover:bg-emerald-900'
                }`}
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                <span className="hidden xl:inline">
                  {soundEnabled ? 'Suara Aktif' : 'Suara Senyap'}
                </span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Keluar dari Layar Penuh (Esc)' : 'Tampilkan Layar Penuh (Fullscreen)'}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                  isFullscreen
                    ? 'bg-white text-[#064E3B] hover:bg-emerald-50'
                    : 'bg-emerald-950/75 text-emerald-100 ring-1 ring-emerald-700/70 hover:bg-emerald-900'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
                <span className="hidden xl:inline">
                  {isFullscreen ? 'Keluar Penuh' : 'Layar Penuh'}
                </span>
              </button>
            </div>

            <div className="border-l border-emerald-800 pl-3 text-right">
              <p className="font-mono text-lg leading-none font-bold text-white tabular-nums sm:text-xl lg:text-2xl">
                {clock.time}{' '}
                <span className="text-xs font-semibold text-amber-300 lg:text-sm">WIB</span>
              </p>
              <p className="mt-0.5 hidden text-[11px] text-emerald-200 sm:block">{clock.date}</p>
            </div>
          </div>
        </div>

        {/* All 6 Official Logos Aligned Horizontally in One Clean Row */}
        <div className="mx-auto mt-2.5 flex max-w-[1680px] items-center justify-center border-t border-emerald-800/80 pt-2">
          <AllLogosStrip surface="dark" size="sm" />
        </div>
      </header>

      {/* Main Single-Screen TV Content Area (Zero Scroll on Smart TV / Desktop) */}
      <main className="mx-auto flex w-full max-w-[1680px] flex-1 flex-col gap-3 px-4 py-3 lg:min-h-0 lg:gap-4 lg:px-7 lg:py-4">
        {error && (
          <div className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 sm:text-sm">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#D97706]" />
              <span>
                Koneksi pembaruan sementara terganggu ({error}). Mencoba ulang otomatis tiap 12 detik.
              </span>
            </div>
            {lastUpdated && (
              <span className="font-mono text-xs font-semibold text-amber-800 tabular-nums whitespace-nowrap">
                Sinkron: {lastUpdated} WIB
              </span>
            )}
          </div>
        )}

        {/* Top Row: 4 Primary High-Contrast Stat Cards (flex-1 so it fills TV height perfectly) */}
        {loading ? (
          <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-2 lg:min-h-0 lg:gap-4 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="min-h-[200px] animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div className="h-5 w-36 rounded bg-slate-200" />
                <div className="mt-6 h-16 w-28 rounded-xl bg-slate-100" />
                <div className="mt-5 h-4 w-44 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-2 lg:min-h-0 lg:gap-4 xl:grid-cols-12">
            {/* Card 1: Total Peserta Terdaftar */}
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5 xl:col-span-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-700 lg:text-base xl:text-lg">
                  Total Peserta Terdaftar
                </h2>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#0F5132]">
                  <Users className="h-5 w-5" />
                </div>
              </div>
              <div className="my-2 lg:my-auto">
                <p className="font-mono text-5xl leading-none font-extrabold tracking-tight text-slate-900 tabular-nums lg:text-6xl xl:text-7xl">
                  {total}
                </p>
                <p className="mt-1.5 text-xs font-medium text-slate-500 lg:text-sm">
                  Peserta terdata (Online &amp; Offline)
                </p>
              </div>
              <div className="border-t border-slate-100 pt-2.5 text-xs font-medium text-slate-600 lg:text-sm">
                Belum registrasi ulang:{' '}
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {Math.max(0, total - hadir)}
                </span>{' '}
                peserta
              </div>
            </section>

            {/* Card 2: Sudah Hadir & No. Urut Terakhir (Primary Focal Highlight) */}
            <section className="flex flex-col justify-between rounded-2xl bg-[#0F5132] p-4 text-white shadow-md lg:p-5 xl:col-span-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-emerald-100 lg:text-base xl:text-lg">
                  Sudah Hadir &amp; No. Urut Terakhir
                </h2>
                <span className="font-mono text-xs font-bold text-amber-300 tabular-nums lg:text-sm whitespace-nowrap">
                  {hadir} Hadir
                </span>
              </div>

              <div className="my-2 flex flex-col items-center justify-center rounded-2xl bg-[#064E3B] px-4 py-3.5 text-center ring-1 ring-emerald-700/60 lg:my-auto lg:py-5">
                <p className="text-[11px] font-semibold tracking-wider text-amber-300 uppercase">
                  Nomor Urut Terakhir
                </p>
                <p className="mt-1 font-mono text-6xl leading-none font-extrabold tracking-tight text-white tabular-nums lg:text-7xl xl:text-[84px]">
                  {lastQueueFormatted}
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-emerald-800 pt-2.5 text-xs text-emerald-100 lg:text-sm">
                <span>Kehadiran dari total</span>
                <span className="font-mono font-bold text-amber-300 tabular-nums">
                  {total > 0 ? Math.round((hadir / total) * 100) : 0}%
                </span>
              </div>
            </section>

            {/* Card 3: Sedang Ditangani */}
            <section className="flex min-h-0 flex-col rounded-2xl border-2 border-[#D97706] bg-white p-4 shadow-sm lg:p-5 xl:col-span-3">
              <div className="flex shrink-0 items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 lg:text-base xl:text-lg">
                    Sedang Ditangani
                  </h2>
                  <p className="text-[11px] font-medium text-amber-700 lg:text-xs">
                    Di dalam ruang tindakan medis
                  </p>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-[#D97706]">
                  <Stethoscope className="h-5 w-5" />
                </div>
              </div>

              <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-0.5">
                {sedangDitangani.length === 0 ? (
                  <div className="flex h-full min-h-[110px] flex-col items-center justify-center rounded-xl bg-slate-50 p-3 text-center">
                    <Clock className="h-6 w-6 text-slate-400" />
                    <p className="mt-1.5 text-xs font-semibold text-slate-600 lg:text-sm">
                      Belum ada peserta di ruang tindakan
                    </p>
                  </div>
                ) : (
                  sedangDitangani.map((item, idx) => (
                    <div
                      key={`${item.noUrut}-${idx}`}
                      className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/75 px-3 py-2.5"
                    >
                      <span className="flex min-w-[60px] items-center justify-center rounded-lg bg-[#D97706] px-2 py-1 font-mono text-xl font-extrabold text-white tabular-nums lg:text-2xl">
                        {formatQueueNumber(item.noUrut)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-base font-extrabold text-slate-900 lg:text-lg">
                          {item.namaAnak || '-'}
                        </p>
                        <p className="text-[11px] font-semibold text-amber-800">Sedang Ditangani</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Card 4: Sudah Ditangani (Selesai) */}
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5 xl:col-span-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-700 lg:text-base xl:text-lg">
                  Sudah Ditangani (Selesai)
                </h2>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#0F5132]">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
              </div>

              <div className="my-2 lg:my-auto">
                <div className="flex items-baseline gap-2">
                  <p className="font-mono text-5xl leading-none font-extrabold tracking-tight text-[#0F5132] tabular-nums lg:text-6xl xl:text-7xl">
                    {selesai}
                  </p>
                  <span className="text-base font-semibold text-slate-400 tabular-nums lg:text-lg">
                    / {hadir} hadir
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-medium text-slate-500 lg:text-sm">
                  Peserta telah selesai tindakan khitan
                </p>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-bold lg:text-sm">
                  <span className="text-slate-600">Progres Penyelesaian</span>
                  <span className="font-mono text-[#0F5132] tabular-nums">{progressPct}%</span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#0F5132] transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </section>
          </div>
        )}

        {/* Bottom Panel: Antrean Berikutnya (Compact fixed height so entire TV screen fits 100% without scroll) */}
        <section className="shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#064E3B] px-5 py-2.5 text-white">
            <h2 className="text-sm font-extrabold tracking-wide sm:text-base lg:text-lg">
              ANTREAN BERIKUTNYA — MOHON BERSIAP
            </h2>
            <span className="text-[11px] font-medium text-emerald-200 sm:text-xs">
              {isSupabaseEnabled ? 'Pembaruan Real-time Aktif' : 'Auto-refresh tiap 12 detik'}
              {lastUpdated ? ` · Sinkron terakhir ${lastUpdated} WIB` : ''}
            </span>
          </div>

          <div className="p-3.5 lg:p-4">
            {loading ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-18 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            ) : antreanBerikutnya.length === 0 ? (
              <div className="py-4 text-center">
                <p className="text-sm font-semibold text-slate-600 lg:text-base">
                  Tidak ada antrean menunggu saat ini.
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Peserta yang baru melakukan registrasi ulang akan langsung tampil di sini.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5 lg:gap-3">
                {antreanBerikutnya.map((item, index) => (
                  <div
                    key={`${item.noUrut}-${index}`}
                    className={`flex items-center gap-3 rounded-xl border p-3 ${
                      index === 0
                        ? 'border-emerald-300 bg-emerald-50/75'
                        : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <div
                      className={`flex h-13 min-w-[62px] shrink-0 items-center justify-center rounded-xl font-mono text-2xl font-extrabold tabular-nums lg:h-14 lg:min-w-[66px] lg:text-3xl ${
                        index === 0
                          ? 'bg-[#0F5132] text-white'
                          : 'bg-white text-[#064E3B] ring-1 ring-slate-200'
                      }`}
                    >
                      {formatQueueNumber(item.noUrut)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-slate-500">
                        {index === 0 ? 'Berikutnya (#1)' : `Antrean #${index + 1}`}
                      </p>
                      <p className="mt-0.5 truncate text-base font-extrabold text-slate-900 lg:text-lg">
                        {item.namaAnak || '-'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
