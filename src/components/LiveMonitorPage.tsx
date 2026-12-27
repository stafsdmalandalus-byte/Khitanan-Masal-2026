import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Maximize2,
  Minimize2,
  Play,
  SlidersHorizontal,
  Stethoscope,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  fetchActionRoomsCapacity,
  fetchMonitorStats,
  getLocalActionRoomsCapacity,
  isSupabaseEnabled,
  subscribeActionRoomsRealtime,
  subscribePesertaRealtime,
  subscribeRecallCallouts,
} from '../api/dataService';
import type { MonitorQueueItem, MonitorStats } from '../types';
import {
  MAX_SPEECH_RATE,
  MIN_SPEECH_RATE,
  enqueueQueueCalls,
  getSpeechRate,
  saveSpeechRate,
  stopAllAnnouncements,
  testMonitorAnnouncement,
  unlockMonitorAudio,
  warmupVoices,
} from '../utils/audio';
import { getCachedMonitorStats } from '../utils/cache';
import { formatQueueNumber } from '../utils/helpers';
import { AllLogosStrip } from './InstitutionLogo';
import { PWAInstallButton } from './PWAInstallButton';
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
  const [controlsMenuOpen, setControlsMenuOpen] = useState(false);
  const [speechRate, setSpeechRate] = useState<number>(() => getSpeechRate());
  const [actionRoomsCapacity, setActionRoomsCapacity] = useState<number>(() =>
    getLocalActionRoomsCapacity()
  );
  const [spotlightCallout, setSpotlightCallout] = useState<MonitorQueueItem | null>(null);
  const [justCalledKeys, setJustCalledKeys] = useState<Set<string>>(() => new Set());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  const soundEnabledRef = useRef(false);
  const knownActiveKeysRef = useRef<Set<string> | null>(null);
  const spotlightTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const controlsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    warmupVoices();
    return () => {
      stopAllAnnouncements();
      if (spotlightTimerRef.current !== null) window.clearTimeout(spotlightTimerRef.current);
      if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!controlsMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (controlsMenuRef.current && !controlsMenuRef.current.contains(e.target as Node)) {
        setControlsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setControlsMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [controlsMenuOpen]);

  const triggerVisualCallout = useCallback((items: MonitorQueueItem[]) => {
    if (items.length === 0) return;
    const latest = items[items.length - 1];
    setSpotlightCallout(latest);

    if (spotlightTimerRef.current !== null) window.clearTimeout(spotlightTimerRef.current);
    spotlightTimerRef.current = window.setTimeout(() => {
      setSpotlightCallout(null);
    }, 8500);

    setJustCalledKeys(new Set(items.map((item) => `${item.noUrut}-${item.namaAnak}`)));
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => {
      setJustCalledKeys(new Set());
    }, 12000);
  }, []);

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
      unlockMonitorAudio();
      showToast({
        type: 'success',
        title: 'Suara Panggilan TV Aktif',
        message: `Setiap pergantian peserta di ${actionRoomsCapacity} ruang tindakan akan dipanggil otomatis.`,
      });
    } else {
      stopAllAnnouncements();
    }
  };

  const handleChangeSpeechRate = (nextRate: number) => {
    const saved = saveSpeechRate(nextRate);
    setSpeechRate(saved);
  };

  const handleTestVoice = () => {
    if (!soundEnabled) {
      setSoundEnabled(true);
      soundEnabledRef.current = true;
    }
    testMonitorAnnouncement();
  };

  const loadMonitorData = useCallback(
    async (isInitial = false) => {
      if (isInitial) setLoading(true);
      try {
        const result = await fetchMonitorStats();

        const currentKeys = new Set(
          result.sedangDitangani.map((item) => `${item.noUrut}-${item.namaAnak}`)
        );

        if (knownActiveKeysRef.current !== null) {
          const newlyCalled = result.sedangDitangani.filter(
            (item) => !knownActiveKeysRef.current!.has(`${item.noUrut}-${item.namaAnak}`)
          );
          if (newlyCalled.length > 0) {
            triggerVisualCallout(newlyCalled);
            if (soundEnabledRef.current) {
              enqueueQueueCalls(
                newlyCalled.map((item) => ({
                  noUrut: formatQueueNumber(item.noUrut),
                  namaAnak: item.namaAnak,
                }))
              );
            }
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
    },
    [triggerVisualCallout]
  );

  useEffect(() => {
    loadMonitorData(stats === null);
    fetchActionRoomsCapacity()
      .then((cap) => setActionRoomsCapacity(cap))
      .catch(() => {});

    // Real-time instant push via Supabase when enabled (<1s TV updates)
    const unsubscribeDb = subscribePesertaRealtime(() => {
      loadMonitorData(false);
    });

    const unsubscribeCapacity = subscribeActionRoomsRealtime((cap) => {
      setActionRoomsCapacity(cap);
    });

    // Listen for manual "Panggil Ulang Suara" broadcasts from Medical Control dashboard
    const unsubscribeRecall = subscribeRecallCallouts((payload) => {
      const target: MonitorQueueItem = {
        noUrut: payload.noUrut,
        namaAnak: payload.namaAnak,
      };
      triggerVisualCallout([target]);
      if (soundEnabledRef.current) {
        enqueueQueueCalls([
          {
            noUrut: formatQueueNumber(payload.noUrut),
            namaAnak: payload.namaAnak,
          },
        ]);
      }
    });

    const pollMs = isSupabaseEnabled ? 30000 : 12000;
    const pollInterval = window.setInterval(() => {
      loadMonitorData(false);
    }, pollMs);

    const clockInterval = window.setInterval(() => {
      setClock(getWibClock());
    }, 1000);

    return () => {
      unsubscribeDb();
      unsubscribeCapacity();
      unsubscribeRecall();
      window.clearInterval(pollInterval);
      window.clearInterval(clockInterval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadMonitorData, triggerVisualCallout]);

  const total = stats?.total ?? 0;
  const hadir = stats?.hadir ?? 0;
  const selesai = stats?.selesai ?? 0;
  const progressPct = hadir > 0 ? Math.min(100, Math.round((selesai / hadir) * 100)) : 0;
  const sedangDitangani = stats?.sedangDitangani ?? [];
  const antreanBerikutnya = (stats?.antreanBerikutnya ?? []).slice(0, 5);
  const lastQueueFormatted = formatQueueNumber(stats?.noUrutTerakhir);

  const marqueeText =
    'Pesantren Islam Internasional Al-Andalus Putri · Yayasan Darul Iman Wattaqwa · Pemerintah Desa Balekambang · Yayasan Islam Al-Furqon Magelang · Rumah Sakit Syariah Nur Hidayah Yogyakarta · Markaz Bersama As-Sunnah · Sedekah Kreatif · Senin, 28 Desember 2026';

  return (
    <div className="poster-canvas-bg flex min-h-screen flex-col text-[#113324] lg:h-screen lg:overflow-hidden">
      {/* Compact Single-Screen Smart TV Header */}
      <header className="poster-kop-bg shrink-0 border-b-2 border-[#D99B00]/60 px-4 py-2 text-[#113E2B] lg:px-7 lg:py-2.5">
        {/* Row 1: LIVE Left · All 7 Official Logos Center · Single Pengaturan Menu Right */}
        <div className="mx-auto grid max-w-[1680px] grid-cols-[auto_1fr_auto] items-center gap-3">
          <div className="flex items-center justify-self-start">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-[11px] font-bold tracking-wider text-[#991B1B] whitespace-nowrap">
              <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
              LIVE
            </span>
          </div>

          <div className="flex min-w-0 justify-center">
            <AllLogosStrip surface="light" size="xs" />
          </div>

          {/* Single Compact Menu Button */}
          <div ref={controlsMenuRef} className="relative justify-self-end">
            <button
              type="button"
              onClick={() => setControlsMenuOpen((v) => !v)}
              aria-expanded={controlsMenuOpen}
              aria-label="Pengaturan Monitor TV"
              title="Pengaturan suara, kecepatan, dan layar penuh"
              className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                controlsMenuOpen
                  ? 'border-[#2B825B] bg-[#2B825B] text-white'
                  : 'border-[#B5DEC8] bg-white text-[#145339] hover:bg-[#EDF8F2]'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  soundEnabled ? 'bg-[#16A34A]' : 'bg-[#D97706]'
                }`}
              />
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pengaturan</span>
            </button>

            {controlsMenuOpen && (
              <div className="absolute top-11 right-0 z-40 w-72 rounded-2xl border border-[#CBE3D4] bg-white p-3.5 text-left text-[#113324] shadow-xl sm:w-80">
                {/* 1. Sound Toggle */}
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E6F2EB]">
                  <div className="flex items-center gap-2">
                    {soundEnabled ? (
                      <Volume2 className="h-4 w-4 text-[#2B825B]" />
                    ) : (
                      <VolumeX className="h-4 w-4 text-[#B48200]" />
                    )}
                    <span className="text-xs font-extrabold text-[#113E2B]">
                      Suara Panggilan TV
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleSound}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      soundEnabled
                        ? 'bg-[#2B825B] text-white hover:bg-[#236D4B]'
                        : 'border border-[#B5DEC8] bg-[#EDF8F2] text-[#145339] hover:bg-[#DFF2E7]'
                    }`}
                  >
                    {soundEnabled ? 'Aktif' : 'Aktifkan'}
                  </button>
                </div>

                {/* 2. Speech Speed & Test Voice */}
                <div className="py-3 border-b border-[#E6F2EB] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#35634E]">
                      Tempo ({speechRate.toFixed(2)}x)
                    </span>
                    <button
                      type="button"
                      onClick={handleTestVoice}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#2B825B] px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-[#236D4B] whitespace-nowrap"
                    >
                      <Play className="h-3 w-3" />
                      Tes Suara
                    </button>
                  </div>

                  <input
                    type="range"
                    min={MIN_SPEECH_RATE}
                    max={MAX_SPEECH_RATE}
                    step={0.02}
                    value={speechRate}
                    onChange={(e) => handleChangeSpeechRate(parseFloat(e.target.value))}
                    aria-label="Geser kecepatan suara"
                    className="h-2 w-full cursor-pointer accent-[#2B825B]"
                  />

                  <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#EEF7F2] p-1">
                    {(
                      [
                        { label: 'Pelan', rate: 0.68 },
                        { label: 'Sedang', rate: 0.78 },
                        { label: 'Normal', rate: 0.92 },
                      ] as const
                    ).map((preset) => {
                      const active = Math.abs(speechRate - preset.rate) < 0.02;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => handleChangeSpeechRate(preset.rate)}
                          className={`rounded-md px-2 py-1 text-[11px] font-bold transition-colors ${
                            active
                              ? 'bg-[#2B825B] text-white'
                              : 'text-[#2A5E46] hover:text-[#113E2B]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Fullscreen & Install PWA */}
                <div className="pt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setControlsMenuOpen(false);
                      toggleFullscreen();
                    }}
                    className={`flex flex-1 h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      isFullscreen
                        ? 'border-[#2B825B] bg-[#2B825B] text-white'
                        : 'border-[#B5DEC8] bg-[#F2F9F5] text-[#145339] hover:bg-[#E1F3EE]'
                    }`}
                  >
                    {isFullscreen ? (
                      <Minimize2 className="h-3.5 w-3.5" />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5" />
                    )}
                    <span>{isFullscreen ? 'Keluar Penuh' : 'Layar Penuh'}</span>
                  </button>

                  <PWAInstallButton compact />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Centered Event Title */}
        <div className="mx-auto mt-1.5 max-w-[1680px] text-center">
          <h1 className="text-base leading-tight font-extrabold tracking-tight text-[#004D40] sm:text-2xl lg:text-[26px]">
            Monitor Antrean Khitan Massal 2026
          </h1>
        </div>

        {/* Row 3: Running Marquee Text of Institutions (Warm Cream-Gold Strip) */}
        <div className="mx-auto mt-1.5 max-w-[1680px] overflow-hidden rounded-lg border border-[#F3D77D] bg-[#FFFBEB] py-1">
          <div className="monitor-marquee-track text-xs font-bold text-[#78350F] sm:text-sm">
            <span className="shrink-0 pr-12">{marqueeText}</span>
            <span className="shrink-0 pr-12" aria-hidden="true">
              {marqueeText}
            </span>
          </div>
        </div>

        {/* Row 4: WIB Clock & Date Directly Under Running Text */}
        <div className="mx-auto mt-1.5 flex max-w-[1680px] items-baseline justify-center gap-2">
          <span className="font-mono text-base font-extrabold text-[#004D40] tabular-nums sm:text-lg lg:text-xl">
            {clock.time} WIB
          </span>
          <span className="text-xs font-semibold text-[#145339] sm:text-sm">
            · {clock.date}
          </span>
        </div>
      </header>

      {/* Main Single-Screen TV Content Area */}
      <main className="mx-auto flex w-full max-w-[1680px] flex-1 flex-col gap-3 px-4 py-3 lg:min-h-0 lg:gap-4 lg:px-7 lg:py-4">
        {/* Prominent Visual Callout Banner when a New Queue Number is Automatically Called */}
        {spotlightCallout && (
          <div
            role="status"
            aria-live="polite"
            className="flex shrink-0 items-center justify-between gap-4 rounded-2xl border border-[#D4A100] bg-[#246E4D] px-5 py-3 text-white shadow-sm"
          >
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#F2C94C] text-[#113E2B]">
                <Volume2 className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-widest text-[#FDE68A] uppercase sm:text-xs">
                  Panggilan Masuk Ruang Tindakan
                </p>
                <p className="truncate text-lg font-extrabold text-white sm:text-2xl lg:text-[26px]">
                  No. Urut{' '}
                  <span className="font-mono text-[#FDE68A] tabular-nums">
                    {formatQueueNumber(spotlightCallout.noUrut)}
                  </span>{' '}
                  — {spotlightCallout.namaAnak}
                </p>
              </div>
            </div>
            <span className="hidden shrink-0 rounded-lg border border-white/20 bg-[#1B573C] px-3.5 py-2 text-xs font-semibold text-emerald-50 sm:inline-block">
              Silakan Menuju Ruang Tindakan
            </span>
          </div>
        )}

        {error && (
          <div className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-900 sm:text-sm">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#C81E1E]" />
              <span>
                Koneksi pembaruan sementara terganggu ({error}). Mencoba ulang otomatis tiap 12 detik.
              </span>
            </div>
            {lastUpdated && (
              <span className="font-mono text-xs font-semibold text-red-800 tabular-nums whitespace-nowrap">
                Sinkron: {lastUpdated} WIB
              </span>
            )}
          </div>
        )}

        {/* Top Row: 4 Fresh Hijau Muda & White High-Contrast Stat Panels */}
        {loading ? (
          <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-2 lg:min-h-0 lg:gap-4 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="min-h-[200px] animate-pulse rounded-2xl border border-[#CBE3D4] bg-white p-5"
              >
                <div className="h-5 w-36 rounded bg-[#E4F2EA]" />
                <div className="mt-6 h-16 w-28 rounded-xl bg-[#EEF7F2]" />
                <div className="mt-5 h-4 w-44 rounded bg-[#EEF7F2]" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-2 lg:min-h-0 lg:gap-4 xl:grid-cols-12">
            {/* Card 1: Total Peserta Terdaftar (Ocean Blue Accent) */}
            <section className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#BAE6FD] bg-gradient-to-b from-[#F0F9FF] via-white to-white p-4 pt-5 lg:p-5 lg:pt-6 xl:col-span-3">
              <div className="absolute inset-x-0 top-0 h-1.5 bg-[#0284C7]" />
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#0C4A6E] lg:text-base xl:text-lg">
                  Total Peserta
                </h2>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#0284C7]">
                  <Users className="h-5 w-5" />
                </div>
              </div>
              <div className="my-2 lg:my-auto">
                <p className="font-mono text-5xl leading-none font-extrabold tracking-tight text-[#0369A1] tabular-nums lg:text-6xl xl:text-7xl">
                  {total}
                </p>
              </div>
              <div className="border-t border-[#E0F2FE] pt-2.5 text-xs font-medium text-[#335C75] lg:text-sm">
                Belum hadir:{' '}
                <span className="font-mono font-bold text-[#0369A1] tabular-nums">
                  {Math.max(0, total - hadir)}
                </span>{' '}
                peserta
              </div>
            </section>

            {/* Card 2: Sudah Hadir & No. Urut Terakhir (Emerald & Gold Hero Focal Anchor) */}
            <section className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#003D33] bg-gradient-to-br from-[#005A4B] via-[#004D40] to-[#063A30] p-4 pt-5 text-white lg:p-5 lg:pt-6 xl:col-span-3">
              <div className="absolute inset-x-0 top-0 h-1.5 bg-[#F2C200]" />
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-emerald-50 lg:text-base xl:text-lg">
                  Sudah Hadir &amp; No. Urut
                </h2>
                <span className="font-mono text-xs font-bold text-[#FDE68A] tabular-nums lg:text-sm whitespace-nowrap">
                  {hadir} Hadir
                </span>
              </div>

              <div className="my-2 flex flex-col items-center justify-center rounded-xl border border-[#F2C200]/30 bg-[#003B31]/80 px-4 py-4 text-center lg:my-auto lg:py-6">
                <p className="text-[11px] font-semibold tracking-wider text-[#FDE68A] uppercase">
                  Nomor Urut Terakhir
                </p>
                <p className="mt-1.5 font-mono text-6xl leading-none font-extrabold tracking-tight text-white tabular-nums lg:text-7xl xl:text-[84px]">
                  {lastQueueFormatted}
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-white/20 pt-2.5 text-xs text-emerald-50 lg:text-sm">
                <span>Kehadiran dari total</span>
                <span className="font-mono font-bold text-[#FDE68A] tabular-nums">
                  {total > 0 ? Math.round((hadir / total) * 100) : 0}%
                </span>
              </div>
            </section>

            {/* Card 3: Sedang Ditangani (Warm Amber Active Treatment Accent) */}
            <section className="relative flex min-h-0 flex-col overflow-hidden rounded-2xl border border-[#FDE68A] bg-gradient-to-b from-[#FFFBEB] via-white to-white p-4 pt-5 lg:p-5 lg:pt-6 xl:col-span-3">
              <div className="absolute inset-x-0 top-0 h-1.5 bg-[#F59E0B]" />
              <div className="flex shrink-0 items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#78350F] lg:text-base xl:text-lg">
                    Sedang Ditangani
                  </h2>
                  <p className="text-[11px] font-medium text-[#92400E] lg:text-xs">
                    {sedangDitangani.length} dari {actionRoomsCapacity} ruang tindakan terisi
                  </p>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#D97706]">
                  <Stethoscope className="h-5 w-5" />
                </div>
              </div>

              <div
                className={`mt-3 flex-1 overflow-y-auto pr-0.5 ${
                  sedangDitangani.length > 5
                    ? 'grid grid-cols-1 gap-1.5 sm:grid-cols-2 content-start'
                    : 'space-y-2'
                }`}
              >
                {sedangDitangani.length === 0 ? (
                  <div className="flex h-full min-h-[110px] flex-col items-center justify-center rounded-xl border border-[#FDE68A]/70 bg-[#FFFDF5] p-3 text-center">
                    <Clock className="h-6 w-6 text-[#D97706]" />
                    <p className="mt-1.5 text-xs font-semibold text-[#92400E] lg:text-sm">
                      Belum ada peserta di ruang tindakan
                    </p>
                  </div>
                ) : (
                  sedangDitangani.map((item, idx) => {
                    const itemKey = `${item.noUrut}-${item.namaAnak}`;
                    const isFreshCall = justCalledKeys.has(itemKey);
                    const compact = sedangDitangani.length > 5;
                    return (
                      <div
                        key={`${itemKey}-${idx}`}
                        className={`flex items-center rounded-xl border transition-colors ${
                          compact ? 'gap-2 px-2.5 py-1.5' : 'gap-3 px-3 py-2'
                        } ${
                          isFreshCall
                            ? 'border-[#F59E0B] bg-[#FEF3C7]'
                            : 'border-[#FDE68A] bg-[#FFFDF5]'
                        }`}
                      >
                        <span
                          className={`flex shrink-0 items-center justify-center rounded-lg font-mono font-extrabold tabular-nums ${
                            compact
                              ? 'min-w-[40px] px-1.5 py-0.5 text-sm lg:text-base'
                              : 'min-w-[52px] px-2 py-1 text-lg lg:text-xl'
                          } ${
                            isFreshCall
                              ? 'bg-[#B45309] text-[#FEF3C7]'
                              : 'bg-[#D97706] text-white'
                          }`}
                        >
                          {formatQueueNumber(item.noUrut)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`truncate font-extrabold text-[#451A03] ${
                              compact ? 'text-xs lg:text-sm' : 'text-sm lg:text-base'
                            }`}
                          >
                            {item.namaAnak || '-'}
                          </p>
                          <p
                            className={`truncate font-semibold ${
                              compact ? 'text-[10px]' : 'text-[11px]'
                            } ${isFreshCall ? 'text-[#92400E]' : 'text-[#B45309]'}`}
                          >
                            {isFreshCall ? 'Baru Dipanggil — Masuk' : 'Sedang Ditangani'}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Card 4: Sudah Ditangani / Selesai (Fresh Teal Completion Accent) */}
            <section className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#99F6E4] bg-gradient-to-b from-[#F0FDFA] via-white to-white p-4 pt-5 lg:p-5 lg:pt-6 xl:col-span-3">
              <div className="absolute inset-x-0 top-0 h-1.5 bg-[#0D9488]" />
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#134E4A] lg:text-base xl:text-lg">
                  Sudah Selesai
                </h2>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#CCFBF1] text-[#0F766E]">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
              </div>

              <div className="my-2 lg:my-auto">
                <div className="flex items-baseline gap-2">
                  <p className="font-mono text-5xl leading-none font-extrabold tracking-tight text-[#0F766E] tabular-nums lg:text-6xl xl:text-7xl">
                    {selesai}
                  </p>
                  <span className="text-base font-semibold text-[#2D6A65] tabular-nums lg:text-lg">
                    / {hadir} hadir
                  </span>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-bold lg:text-sm">
                  <span className="text-[#115E59]">Progres</span>
                  <span className="font-mono text-[#0F766E] tabular-nums">{progressPct}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#CCFBF1]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#0D9488] to-[#10B981] transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </section>
          </div>
        )}

        {/* Bottom Panel: Antrean Berikutnya (Distinct Next-Up Indigo Spotlight + Soft Pastel Queue Cards) */}
        <section className="shrink-0 overflow-hidden rounded-2xl border border-[#CBE3D4] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE7E1] bg-gradient-to-r from-[#EEF2FF] via-[#F0FDF4] to-[#FFFBEB] px-5 py-2.5">
            <div className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 shrink-0 text-[#4F46E5]" />
              <h2 className="text-sm font-extrabold tracking-wide text-[#113E2B] sm:text-base lg:text-lg">
                Antrean Berikutnya — Mohon Bersiap
              </h2>
            </div>
            {lastUpdated && (
              <span className="font-mono text-[11px] font-medium text-[#35634E] tabular-nums sm:text-xs">
                Sinkron {lastUpdated} WIB
              </span>
            )}
          </div>

          <div className="p-3.5 lg:p-4">
            {loading ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-18 animate-pulse rounded-xl bg-[#EDF7F1]" />
                ))}
              </div>
            ) : antreanBerikutnya.length === 0 ? (
              <div className="py-4 text-center">
                <p className="text-sm font-semibold text-[#2E5D47] lg:text-base">
                  Belum ada antrean menunggu.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5 lg:gap-3">
                {antreanBerikutnya.map((item, index) => {
                  const slotThemes = [
                    {
                      card: 'border-[#818CF8] bg-[#EEF2FF]',
                      badge: 'bg-[#4F46E5] text-white',
                      label: 'text-[#4338CA]',
                      name: 'text-[#1E1B4B]',
                    },
                    {
                      card: 'border-[#99F6E4] bg-[#F0FDFA]',
                      badge: 'border border-[#5EEAD4] bg-[#CCFBF1] text-[#0F766E]',
                      label: 'text-[#0F766E]',
                      name: 'text-[#134E4A]',
                    },
                    {
                      card: 'border-[#BAE6FD] bg-[#F0F9FF]',
                      badge: 'border border-[#7DD3FC] bg-[#E0F2FE] text-[#0369A1]',
                      label: 'text-[#0369A1]',
                      name: 'text-[#0C4A6E]',
                    },
                    {
                      card: 'border-[#FDE68A] bg-[#FFFBEB]',
                      badge: 'border border-[#FCD34D] bg-[#FEF3C7] text-[#B45309]',
                      label: 'text-[#B45309]',
                      name: 'text-[#451A03]',
                    },
                    {
                      card: 'border-[#DDD6FE] bg-[#F5F3FF]',
                      badge: 'border border-[#C4B5FD] bg-[#EDE9FE] text-[#6D28D9]',
                      label: 'text-[#6D28D9]',
                      name: 'text-[#2E1065]',
                    },
                  ] as const;
                  const theme = slotThemes[index] ?? slotThemes[1];

                  return (
                    <div
                      key={`${item.noUrut}-${index}`}
                      className={`flex items-center gap-3 rounded-xl border p-3 ${theme.card}`}
                    >
                      <div
                        className={`flex h-13 min-w-[62px] shrink-0 items-center justify-center rounded-xl font-mono text-2xl font-extrabold tabular-nums lg:h-14 lg:min-w-[66px] lg:text-3xl ${theme.badge}`}
                      >
                        {formatQueueNumber(item.noUrut)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className={`text-[11px] font-bold ${theme.label}`}>
                          {index === 0 ? 'Berikutnya (#1)' : `Antrean #${index + 1}`}
                        </p>
                        <p className={`mt-0.5 truncate text-base font-extrabold lg:text-lg ${theme.name}`}>
                          {item.namaAnak || '-'}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
