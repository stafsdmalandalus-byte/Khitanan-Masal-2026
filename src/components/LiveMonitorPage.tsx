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
import { fetchMonitorStats } from '../api/gasApi';
import type { MonitorStats } from '../types';
import { announceQueueCall, playMonitorChime } from '../utils/audio';
import { formatQueueNumber } from '../utils/helpers';
import { InstitutionLogo, PartnerLogosStrip } from './InstitutionLogo';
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
  const [stats, setStats] = useState<MonitorStats | null>(null);
  const [loading, setLoading] = useState(true);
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

      // Detect newly called participant(s) entering "Sedang Ditangani"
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
    loadMonitorData(true);
    const pollInterval = window.setInterval(() => {
      loadMonitorData(false);
    }, 12000);

    const clockInterval = window.setInterval(() => {
      setClock(getWibClock());
    }, 1000);

    return () => {
      window.clearInterval(pollInterval);
      window.clearInterval(clockInterval);
    };
  }, [loadMonitorData]);

  const total = stats?.total ?? 0;
  const hadir = stats?.hadir ?? 0;
  const selesai = stats?.selesai ?? 0;
  const progressPct = hadir > 0 ? Math.min(100, Math.round((selesai / hadir) * 100)) : 0;
  const sedangDitangani = stats?.sedangDitangani ?? [];
  const antreanBerikutnya = (stats?.antreanBerikutnya ?? []).slice(0, 5);
  const lastQueueFormatted = formatQueueNumber(stats?.noUrutTerakhir);

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#F8FAFC] text-slate-900">
      {/* Top Official Header for TV / Projector */}
      <header className="border-b-4 border-[#D97706] bg-[#064E3B] px-5 py-4 text-white shadow-sm lg:px-8 lg:py-5">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4">
          {/* Left Logo */}
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-sm lg:h-16 lg:w-16">
              <InstitutionLogo variant="alandalus" className="h-full w-full" />
            </div>
            <div className="hidden xl:block">
              <p className="text-xs font-semibold text-emerald-200">Penyelenggara</p>
              <p className="text-sm font-bold text-white">Pesantren Islam Internasional</p>
              <p className="text-sm font-bold text-amber-300">Al-Andalus Putri</p>
            </div>
          </div>

          {/* Center Title */}
          <div className="flex-1 text-center">
            <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl lg:text-3xl xl:text-4xl">
              LIVE MONITOR ANTREAN KHITAN MASSAL 2026
            </h1>
            <p className="mt-1 text-xs font-medium text-emerald-100 sm:text-sm lg:text-base">
              Senin, 28 Desember 2026 · Pesantren Islam Internasional Al-Andalus Putri &amp; Pemdes
              Balekambang
            </p>
          </div>

          {/* Right: Fullscreen + Sound Toggle + Live Indicator + Real-Time WIB Clock + Kab. Bogor Logo */}
          <div className="flex items-center gap-2.5 sm:gap-3.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleSound}
                title={
                  soundEnabled
                    ? 'Matikan suara panggilan antrean'
                    : 'Aktifkan chime & suara panggilan antrean'
                }
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                  soundEnabled
                    ? 'bg-amber-400 text-[#064E3B] hover:bg-amber-300'
                    : 'bg-emerald-950/70 text-emerald-100 ring-1 ring-emerald-700/70 hover:bg-emerald-900'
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
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                  isFullscreen
                    ? 'bg-white text-[#064E3B] hover:bg-emerald-50'
                    : 'bg-emerald-950/70 text-emerald-100 ring-1 ring-emerald-700/70 hover:bg-emerald-900'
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

            <div className="text-right">
              <div className="inline-flex items-center gap-2 rounded-lg bg-emerald-950/70 px-3 py-1 text-xs font-bold tracking-wider text-emerald-300">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
                LIVE
              </div>
              <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums sm:text-2xl lg:text-3xl">
                {clock.time} <span className="text-sm font-semibold text-amber-300 lg:text-base">WIB</span>
              </p>
              <p className="hidden text-xs text-emerald-200 sm:block">{clock.date}</p>
            </div>
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-sm lg:h-16 lg:w-16">
              <InstitutionLogo variant="bogor" className="h-full w-full" />
            </div>
          </div>
        </div>

        {/* Integrated 4 Partner Logos Strip in TV Header */}
        <div className="mx-auto mt-3.5 flex max-w-[1600px] flex-wrap items-center justify-center gap-3 border-t border-emerald-800/80 pt-3">
          <span className="text-[11px] font-semibold tracking-wider text-emerald-200 uppercase">
            Bekerja Sama &amp; Didukung Oleh:
          </span>
          <PartnerLogosStrip surface="dark" size="sm" />
        </div>
      </header>

      {/* Main Content Grid */}
      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col justify-center gap-5 px-5 py-5 lg:gap-6 lg:px-8 lg:py-7">
        {error && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-5 w-5 shrink-0 text-[#D97706]" />
              <span>
                Koneksi pembaruan sementara terganggu ({error}). Sistem akan mencoba ulang otomatis
                setiap 12 detik.
              </span>
            </div>
            {lastUpdated && (
              <span className="font-mono text-xs font-semibold text-amber-800 tabular-nums whitespace-nowrap">
                Terakhir sinkron: {lastUpdated} WIB
              </span>
            )}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
              >
                <div className="h-5 w-36 rounded bg-slate-200" />
                <div className="mt-8 h-20 w-32 rounded-xl bg-slate-100" />
                <div className="mt-6 h-4 w-48 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-12">
            {/* Card 1: Total Peserta Terdaftar */}
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm xl:col-span-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-700 lg:text-lg">
                  Total Peserta Terdaftar
                </h2>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-[#0F5132]">
                  <Users className="h-6 w-6" />
                </div>
              </div>
              <div className="my-6">
                <p className="font-mono text-6xl font-extrabold tracking-tight text-slate-900 tabular-nums lg:text-7xl">
                  {total}
                </p>
                <p className="mt-2 text-sm font-medium text-slate-500">
                  Peserta terdata (Online &amp; Offline)
                </p>
              </div>
              <div className="border-t border-slate-100 pt-3 text-sm font-medium text-slate-600">
                Belum registrasi ulang:{' '}
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {Math.max(0, total - hadir)}
                </span>{' '}
                peserta
              </div>
            </section>

            {/* Card 2: Sudah Hadir & No. Urut Terakhir (Primary Focal Highlight) */}
            <section className="flex flex-col justify-between rounded-2xl bg-[#0F5132] p-6 text-white shadow-md xl:col-span-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-emerald-100 lg:text-lg">
                  Sudah Hadir &amp; No. Urut Terakhir
                </h2>
                <span className="font-mono text-sm font-bold text-amber-300 tabular-nums">
                  {hadir} Hadir
                </span>
              </div>

              <div className="my-5 rounded-2xl bg-[#064E3B] px-5 py-5 text-center ring-1 ring-emerald-700/60">
                <p className="text-xs font-semibold tracking-wider text-amber-300 uppercase">
                  Nomor Urut Terakhir
                </p>
                <p className="mt-1 font-mono text-7xl leading-none font-extrabold tracking-tight text-white tabular-nums lg:text-8xl">
                  {lastQueueFormatted}
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-emerald-800 pt-3 text-sm text-emerald-100">
                <span>Kehadiran dari total</span>
                <span className="font-mono font-bold text-amber-300 tabular-nums">
                  {total > 0 ? Math.round((hadir / total) * 100) : 0}%
                </span>
              </div>
            </section>

            {/* Card 3: Sedang Ditangani */}
            <section className="flex flex-col justify-between rounded-2xl border-2 border-[#D97706] bg-white p-6 shadow-sm xl:col-span-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 lg:text-lg">Sedang Ditangani</h2>
                  <p className="text-xs font-medium text-amber-700">Di dalam ruang tindakan medis</p>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-[#D97706]">
                  <Stethoscope className="h-6 w-6" />
                </div>
              </div>

              <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto">
                {sedangDitangani.length === 0 ? (
                  <div className="flex h-full min-h-[140px] flex-col items-center justify-center rounded-xl bg-slate-50 p-4 text-center">
                    <Clock className="h-7 w-7 text-slate-400" />
                    <p className="mt-2 text-sm font-semibold text-slate-600">
                      Belum ada peserta di ruang tindakan
                    </p>
                  </div>
                ) : (
                  sedangDitangani.map((item, idx) => (
                    <div
                      key={`${item.noUrut}-${idx}`}
                      className="flex items-center gap-3.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3"
                    >
                      <span className="flex min-w-[68px] items-center justify-center rounded-lg bg-[#D97706] px-2.5 py-1.5 font-mono text-2xl font-extrabold text-white tabular-nums">
                        {formatQueueNumber(item.noUrut)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-lg font-extrabold text-slate-900">
                          {item.namaAnak || '-'}
                        </p>
                        <p className="text-xs font-semibold text-amber-800">Sedang Ditangani</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Card 4: Sudah Ditangani (Selesai) */}
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm xl:col-span-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-700 lg:text-lg">
                  Sudah Ditangani (Selesai)
                </h2>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-[#0F5132]">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
              </div>

              <div className="my-6">
                <div className="flex items-baseline gap-2.5">
                  <p className="font-mono text-6xl font-extrabold tracking-tight text-[#0F5132] tabular-nums lg:text-7xl">
                    {selesai}
                  </p>
                  <span className="text-lg font-semibold text-slate-400 tabular-nums">
                    / {hadir} hadir
                  </span>
                </div>
                <p className="mt-2 text-sm font-medium text-slate-500">
                  Peserta telah selesai tindakan khitan
                </p>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-sm font-bold">
                  <span className="text-slate-600">Progres Penyelesaian</span>
                  <span className="font-mono text-[#0F5132] tabular-nums">{progressPct}%</span>
                </div>
                <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#0F5132] transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </section>
          </div>
        )}

        {/* Bottom Panel: Antrean Berikutnya */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#064E3B] px-6 py-3.5 text-white">
            <h2 className="text-base font-extrabold tracking-wide sm:text-lg">
              ANTREAN BERIKUTNYA — MOHON BERSIAP
            </h2>
            <span className="text-xs font-medium text-emerald-200">
              Diperbarui otomatis setiap 12 detik
              {lastUpdated ? ` · Sinkron terakhir ${lastUpdated} WIB` : ''}
            </span>
          </div>

          <div className="p-5 lg:p-6">
            {loading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            ) : antreanBerikutnya.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-base font-semibold text-slate-600">
                  Tidak ada antrean menunggu saat ini.
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Peserta yang baru melakukan registrasi ulang akan langsung tampil di sini.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {antreanBerikutnya.map((item, index) => (
                  <div
                    key={`${item.noUrut}-${index}`}
                    className={`flex items-center gap-4 rounded-xl border p-4 ${
                      index === 0
                        ? 'border-emerald-300 bg-emerald-50/70'
                        : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <div
                      className={`flex h-16 min-w-[72px] shrink-0 items-center justify-center rounded-xl font-mono text-3xl font-extrabold tabular-nums ${
                        index === 0
                          ? 'bg-[#0F5132] text-white'
                          : 'bg-white text-[#064E3B] ring-1 ring-slate-200'
                      }`}
                    >
                      {formatQueueNumber(item.noUrut)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-500">
                        {index === 0 ? 'Berikutnya (Urutan #1)' : `Antrean #${index + 1}`}
                      </p>
                      <p className="mt-0.5 truncate text-lg font-extrabold text-slate-900">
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
