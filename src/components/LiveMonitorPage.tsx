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
  UserCheck,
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
  const [nextUpHighlighted, setNextUpHighlighted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  const soundEnabledRef = useRef(false);
  const knownActiveKeysRef = useRef<Set<string> | null>(null);
  const prevFirstNextKeyRef = useRef<string | null>(null);
  const spotlightTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const nextHighlightTimerRef = useRef<number | null>(null);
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
      if (nextHighlightTimerRef.current !== null) window.clearTimeout(nextHighlightTimerRef.current);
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
  const belumHadir = Math.max(0, total - hadir);
  const attendancePct = total > 0 ? Math.min(100, Math.round((hadir / total) * 100)) : 0;
  const progressPct = hadir > 0 ? Math.min(100, Math.round((selesai / hadir) * 100)) : 0;
  const sedangDitangani = stats?.sedangDitangani ?? [];
  const antreanBerikutnya = (stats?.antreanBerikutnya ?? []).slice(0, 5);
  const lastQueueFormatted = formatQueueNumber(stats?.noUrutTerakhir);
  const firstNextKey = antreanBerikutnya[0]
    ? `${antreanBerikutnya[0].noUrut}-${antreanBerikutnya[0].namaAnak}`
    : '';

  useEffect(() => {
    if (!firstNextKey) {
      prevFirstNextKeyRef.current = '';
      return;
    }
    if (prevFirstNextKeyRef.current !== null && prevFirstNextKeyRef.current !== firstNextKey) {
      setNextUpHighlighted(true);
      if (nextHighlightTimerRef.current !== null) window.clearTimeout(nextHighlightTimerRef.current);
      nextHighlightTimerRef.current = window.setTimeout(() => {
        setNextUpHighlighted(false);
      }, 2600);
    }
    prevFirstNextKeyRef.current = firstNextKey;
  }, [firstNextKey]);

  const marqueeItems = [
    'Pesantren Islam Internasional Al-Andalus Putri',
    'Yayasan Darul Iman Wattaqwa',
    'Pemerintah Desa Balekambang',
    'Yayasan Islam Al-Furqon Magelang',
    'Rumah Sakit Syariah Nur Hidayah Yogyakarta',
    'Markaz Bersama As-Sunnah',
    'Sedekah Kreatif',
  ];

  return (
    <div className="tv-dashboard-bg flex min-h-screen flex-col text-[var(--text-primary)] lg:h-screen lg:overflow-hidden">
      {/* Compact Single-Screen Smart TV Header */}
      <header className="relative z-50 shrink-0 border-b border-[#E2E8F0] bg-white/92 px-4 py-2 shadow-[0_4px_20px_-8px_rgba(15,23,42,0.06)] backdrop-blur-sm lg:px-7 lg:py-2.5">
        {/* Row 1: LIVE Left · All 7 Official Logos Center · Minimalist Pengaturan Menu Right */}
        <div className="mx-auto grid max-w-[1680px] grid-cols-[auto_1fr_auto] items-center gap-3">
          <div className="flex items-center justify-self-start">
            <span className="inline-flex items-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-1 text-xs font-extrabold tracking-wider text-[#DC2626] shadow-xs whitespace-nowrap">
              <span className="tv-live-dot h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
              LIVE
            </span>
          </div>

          <div className="flex min-w-0 justify-center">
            <div className="max-w-full rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-1 shadow-[0_1px_4px_rgba(15,23,42,0.04)]">
              <AllLogosStrip surface="light" size="xs" />
            </div>
          </div>

          {/* Minimalist Professional Controls Menu */}
          <div ref={controlsMenuRef} className="relative z-50 justify-self-end">
            <button
              type="button"
              onClick={() => setControlsMenuOpen((v) => !v)}
              aria-expanded={controlsMenuOpen}
              aria-label="Pengaturan Monitor TV"
              title="Pengaturan suara, kecepatan, dan layar penuh"
              className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold shadow-xs transition-colors whitespace-nowrap ${
                controlsMenuOpen
                  ? 'border-[#059669] bg-[#064E3B] text-white'
                  : 'border-[#CBD5E1] bg-white text-[#064E3B] hover:border-[#10B981] hover:bg-[#ECFDF5]'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  soundEnabled ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                }`}
              />
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pengaturan</span>
            </button>

            {controlsMenuOpen && (
              <div className="absolute top-11 right-0 z-50 w-72 rounded-2xl border border-[#CBD5E1] bg-white p-3.5 text-left text-[#0F172A] shadow-xl sm:w-80">
                {/* 1. Sound Toggle */}
                <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                  <div className="flex items-center gap-2">
                    {soundEnabled ? (
                      <Volume2 className="h-4 w-4 text-[#059669]" />
                    ) : (
                      <VolumeX className="h-4 w-4 text-[#D97706]" />
                    )}
                    <span className="text-xs font-extrabold text-[#064E3B]">
                      Suara Panggilan TV
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleSound}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      soundEnabled
                        ? 'bg-[#059669] text-white hover:bg-[#047857]'
                        : 'border border-[#A7F3D0] bg-[#ECFDF5] text-[#064E3B] hover:bg-[#D1FAE5]'
                    }`}
                  >
                    {soundEnabled ? 'Aktif' : 'Aktifkan'}
                  </button>
                </div>

                {/* 2. Speech Speed & Test Voice */}
                <div className="space-y-2.5 border-b border-[#E2E8F0] py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#475569]">
                      Tempo ({speechRate.toFixed(2)}x)
                    </span>
                    <button
                      type="button"
                      onClick={handleTestVoice}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#059669] px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-[#047857] whitespace-nowrap"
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
                    className="h-2 w-full cursor-pointer accent-[#059669]"
                  />

                  <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#F1F5F9] p-1">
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
                              ? 'bg-[#059669] text-white'
                              : 'text-[#475569] hover:text-[#0F172A]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Fullscreen & Install PWA */}
                <div className="flex items-center gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setControlsMenuOpen(false);
                      toggleFullscreen();
                    }}
                    className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      isFullscreen
                        ? 'border-[#059669] bg-[#059669] text-white'
                        : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#064E3B] hover:bg-[#ECFDF5]'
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

        {/* Row 2: Centered Authoritative Event Title (#064E3B) */}
        <div className="mx-auto mt-1.5 max-w-[1680px] text-center">
          <h1 className="text-[clamp(1.15rem,2.1vw,1.85rem)] leading-tight font-extrabold tracking-tight text-[#064E3B]">
            Monitor Antrean Khitan Massal 2026
          </h1>
        </div>

        {/* Row 3: White Running Text Strip with Crisp Emerald & Gold Border */}
        <div className="mx-auto mt-1.5 max-w-[1680px] overflow-hidden rounded-xl border border-[#10B981]/55 bg-white py-1.5 shadow-[0_2px_10px_-4px_rgba(5,150,105,0.18)] ring-1 ring-[#FACC15]/30">
          <div className="monitor-marquee-track text-xs font-semibold tracking-wide text-[#0F172A] sm:text-sm">
            {[0, 1].map((dup) => (
              <div
                key={dup}
                aria-hidden={dup === 1 || undefined}
                className="flex shrink-0 items-center gap-3 pr-10"
              >
                {marqueeItems.map((inst) => (
                  <React.Fragment key={`${dup}-${inst}`}>
                    <span className="whitespace-nowrap">{inst}</span>
                    <span className="font-extrabold text-[#EAB308]" aria-hidden="true">
                      ·
                    </span>
                  </React.Fragment>
                ))}
                <span className="font-extrabold text-[#064E3B] whitespace-nowrap">
                  Senin, 28 Desember 2026
                </span>
                <span className="font-extrabold text-[#EAB308]" aria-hidden="true">
                  ·
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Row 4: Prominent Realtime WIB Clock & Date Directly Under Running Text */}
        <div className="mx-auto mt-1.5 flex max-w-[1680px] items-baseline justify-center gap-2.5">
          <span className="font-mono text-[clamp(1.05rem,1.45vw,1.4rem)] font-extrabold text-[#064E3B] tabular-nums">
            {clock.time} WIB
          </span>
          <span className="text-xs font-semibold text-[#475569] sm:text-sm">
            · {clock.date}
          </span>
        </div>
      </header>

      {/* Main Single-Screen TV Content Area */}
      <main className="mx-auto flex w-full max-w-[1680px] flex-1 flex-col gap-3 px-4 py-3 lg:min-h-0 lg:gap-4 lg:px-7 lg:py-3.5">
        {/* Prominent Visual Callout Banner when a New Queue Number is Automatically Called */}
        {spotlightCallout && (
          <div
            role="status"
            aria-live="polite"
            className="flex shrink-0 items-center justify-between gap-4 rounded-2xl border-2 border-[#FACC15] bg-gradient-to-r from-[#064E3B] via-[#047857] to-[#059669] px-5 py-2.5 text-white shadow-md"
          >
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FACC15] text-[#064E3B] shadow-xs">
                <Volume2 className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold tracking-widest text-[#FDE68A] uppercase sm:text-xs">
                  Panggilan Masuk Ruang Tindakan
                </p>
                <p className="truncate text-lg font-extrabold text-white sm:text-2xl lg:text-[26px]">
                  No. Urut{' '}
                  <span className="font-mono text-[#FACC15] tabular-nums">
                    {formatQueueNumber(spotlightCallout.noUrut)}
                  </span>{' '}
                  — {spotlightCallout.namaAnak}
                </p>
              </div>
            </div>
            <span className="hidden shrink-0 rounded-xl border border-white/25 bg-white/15 px-3.5 py-1.5 text-xs font-bold text-white sm:inline-block">
              Silakan Menuju Ruang Tindakan
            </span>
          </div>
        )}

        {error && (
          <div className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-900 sm:text-sm">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#DC2626]" />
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

        {/* Top Row: 4 Colorful & Modern Healthcare Dashboard Stat Panels */}
        {loading ? (
          <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-2 lg:min-h-0 lg:gap-4 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="tv-card min-h-[200px] animate-pulse border border-[#E2E8F0] bg-white p-5"
              >
                <div className="h-5 w-36 rounded-lg bg-[#EFF6FF]" />
                <div className="mt-6 h-16 w-28 rounded-2xl bg-[#ECFDF5]" />
                <div className="mt-5 h-4 w-44 rounded-lg bg-[#F1F5F9]" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-2 lg:min-h-0 lg:gap-4 xl:grid-cols-12">
            {/* Card 1: Total Peserta — Fresh Blue (#3B82F6 / #2563EB) */}
            <section className="tv-card relative flex min-h-0 flex-col justify-between overflow-hidden border border-[#BFDBFE] bg-white xl:col-span-3">
              <div className="h-[7px] w-full shrink-0 bg-[#3B82F6]" />
              <div className="flex flex-1 flex-col justify-between p-4 lg:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-[#0F172A] lg:text-lg xl:text-xl">
                      Total Peserta
                    </h2>
                    <p className="text-xs font-medium text-[#475569]">Terdaftar hari ini</p>
                  </div>
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#DBEAFE] text-[#2563EB]">
                    <Users className="h-6 w-6" />
                  </div>
                </div>

                <div className="my-2 lg:my-auto">
                  <p className="font-mono text-[clamp(3.25rem,5.2vw,5.75rem)] leading-none font-extrabold tracking-tight text-[#2563EB] tabular-nums">
                    {total}
                  </p>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] px-3.5 py-2.5 text-xs font-semibold text-[#334155] lg:text-sm">
                  <span>Belum hadir</span>
                  <span className="font-mono font-extrabold text-[#1D4ED8] tabular-nums">
                    {belumHadir} peserta
                  </span>
                </div>
              </div>
            </section>

            {/* Card 2: Sudah Hadir & Nomor Urut Terakhir — Fresh Emerald & Bright Gold Hero */}
            <section className="tv-card relative flex min-h-0 flex-col justify-between overflow-hidden border border-[#059669] bg-gradient-to-br from-[#10B981] via-[#059669] to-[#047857] text-white xl:col-span-3">
              <div className="h-[7px] w-full shrink-0 bg-[#FACC15]" />
              <div className="flex flex-1 flex-col justify-between p-4 lg:p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-[#FACC15]">
                      <UserCheck className="h-5 w-5" />
                    </div>
                    <h2 className="text-base font-extrabold text-white lg:text-lg xl:text-xl">
                      Sudah Hadir
                    </h2>
                  </div>
                  <div className="rounded-xl border border-white/25 bg-white/15 px-3 py-1 text-right">
                    <span className="font-mono text-base font-extrabold text-white tabular-nums lg:text-lg">
                      {hadir}
                    </span>
                    <span className="ml-1 text-xs font-bold text-[#ECFDF5]">hadir</span>
                  </div>
                </div>

                <div className="my-2 flex flex-col items-center justify-center rounded-2xl border border-[#FACC15]/55 bg-[#064E3B] px-3 py-3 text-center shadow-[0_0_28px_rgba(250,204,21,0.22)] lg:my-auto lg:py-4">
                  <p className="text-[11px] font-extrabold tracking-widest text-[#FACC15] uppercase lg:text-xs">
                    Nomor Urut Terakhir
                  </p>
                  <p className="mt-1 font-mono text-[clamp(3.5rem,5.8vw,6.75rem)] leading-none font-extrabold tracking-tight text-[#FACC15] tabular-nums [text-shadow:0_2px_20px_rgba(250,204,21,0.32)]">
                    {lastQueueFormatted}
                  </p>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold lg:text-sm">
                    <span className="text-[#ECFDF5]">Kehadiran dari total</span>
                    <span className="font-mono font-extrabold text-[#FACC15] tabular-nums">
                      {attendancePct}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#064E3B]/80">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#34D399] to-[#6EE7B7] transition-all duration-500"
                      style={{ width: `${attendancePct}%` }}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Card 3: Sedang Ditangani — Warm Friendly Orange (#F97316 / #C2410C) */}
            <section className="tv-card relative flex min-h-0 flex-col overflow-hidden border border-[#FED7AA] bg-white xl:col-span-3">
              <div className="h-[7px] w-full shrink-0 bg-[#F97316]" />
              <div className="flex min-h-0 flex-1 flex-col p-4 lg:p-5">
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-[#0F172A] lg:text-lg xl:text-xl">
                      Sedang Ditangani
                    </h2>
                    <p className="text-xs font-bold text-[#C2410C]">
                      {sedangDitangani.length} dari {actionRoomsCapacity} ruang tindakan terisi
                    </p>
                  </div>
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFEDD5] text-[#EA580C]">
                    <Stethoscope className="h-6 w-6" />
                  </div>
                </div>

                <div
                  className={`mt-3 min-h-0 flex-1 overflow-y-auto rounded-2xl border border-[#FFEDD5] bg-[#FFF7ED] p-2.5 ${
                    sedangDitangani.length > 5
                      ? 'grid grid-cols-1 content-start gap-1.5 sm:grid-cols-2'
                      : 'space-y-2'
                  }`}
                >
                  {sedangDitangani.length === 0 ? (
                    <div className="flex h-full min-h-[110px] flex-col items-center justify-center p-3 text-center">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#F97316] shadow-xs">
                        <Clock className="h-5 w-5" />
                      </div>
                      <p className="mt-2 text-xs font-bold text-[#9A3412] lg:text-sm">
                        Belum ada peserta di ruang tindakan
                      </p>
                      <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#047857]">
                        <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                        {actionRoomsCapacity} ruang tersedia
                      </span>
                    </div>
                  ) : (
                    sedangDitangani.map((item, idx) => {
                      const itemKey = `${item.noUrut}-${item.namaAnak}`;
                      const isFreshCall = justCalledKeys.has(itemKey);
                      const compact = sedangDitangani.length > 5;
                      return (
                        <div
                          key={`${itemKey}-${idx}`}
                          className={`flex items-center rounded-xl border transition-all duration-300 ${
                            compact ? 'gap-2 px-2.5 py-1.5' : 'gap-3 px-3 py-2'
                          } ${
                            isFreshCall
                              ? 'tv-slot-highlight border-[#F97316] bg-[#FFFBEB] shadow-xs'
                              : 'border-[#FED7AA] bg-white'
                          }`}
                        >
                          <span
                            className={`flex shrink-0 items-center justify-center rounded-lg font-mono font-extrabold tabular-nums ${
                              compact
                                ? 'min-w-[40px] px-1.5 py-0.5 text-sm lg:text-base'
                                : 'min-w-[52px] px-2 py-1 text-lg lg:text-xl'
                            } ${
                              isFreshCall
                                ? 'bg-[#C2410C] text-white'
                                : 'bg-[#F97316] text-white'
                            }`}
                          >
                            {formatQueueNumber(item.noUrut)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`truncate font-extrabold text-[#0F172A] ${
                                compact ? 'text-xs lg:text-sm' : 'text-sm lg:text-base'
                              }`}
                            >
                              {item.namaAnak || '-'}
                            </p>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                  isFreshCall ? 'bg-[#EAB308]' : 'bg-[#F97316]'
                                }`}
                              />
                              <p
                                className={`truncate font-bold ${
                                  compact ? 'text-[10px]' : 'text-[11px]'
                                } ${isFreshCall ? 'text-[#B45309]' : 'text-[#C2410C]'}`}
                              >
                                {isFreshCall ? 'Baru Dipanggil — Masuk' : 'Sedang Ditangani'}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </section>

            {/* Card 4: Sudah Selesai — Fresh Teal (#14B8A6 / #0F766E) */}
            <section className="tv-card relative flex min-h-0 flex-col justify-between overflow-hidden border border-[#99F6E4] bg-white xl:col-span-3">
              <div className="h-[7px] w-full shrink-0 bg-[#14B8A6]" />
              <div className="flex flex-1 flex-col justify-between p-4 lg:p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-[#0F172A] lg:text-lg xl:text-xl">
                      Sudah Selesai
                    </h2>
                    <p className="text-xs font-medium text-[#475569]">Tindakan tuntas</p>
                  </div>
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#CCFBF1] text-[#0D9488]">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                </div>

                <div className="my-2 lg:my-auto">
                  <div className="flex items-baseline gap-2.5">
                    <p className="font-mono text-[clamp(3.25rem,5.2vw,5.75rem)] leading-none font-extrabold tracking-tight text-[#0D9488] tabular-nums">
                      {selesai}
                    </p>
                    <span className="text-base font-bold text-[#475569] tabular-nums lg:text-lg">
                      / {hadir} hadir
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-[#CCFBF1] bg-[#F0FDFA] px-3.5 py-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold lg:text-sm">
                    <span className="text-[#0F766E]">Progres Penyelesaian</span>
                    <span className="font-mono font-extrabold text-[#0F766E] tabular-nums">
                      {progressPct}%
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-[#CCFBF1]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#14B8A6] to-[#10B981] transition-all duration-500"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* Bottom Panel: Antrean Berikutnya — Friendly Purple (#8B5CF6 / #6D28D9) + Gold Spotlight (#FACC15) */}
        <section className="tv-card relative shrink-0 overflow-hidden border border-[#DDD6FE] bg-[#F5F3FF]">
          <div className="h-[6px] w-full bg-[#8B5CF6]" />
          <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-[#6D28D9] via-[#7C3AED] to-[#5B21B6] px-5 py-2.5 text-white">
            <div className="flex items-center gap-2.5">
              <Clock className="h-5 w-5 shrink-0 text-[#FACC15]" />
              <h2 className="text-sm font-extrabold tracking-wide uppercase sm:text-base lg:text-lg">
                Antrean Berikutnya — Mohon Bersiap
              </h2>
            </div>
            {lastUpdated && (
              <span className="rounded-lg border border-white/25 bg-white/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums sm:text-xs">
                Sinkron {lastUpdated} WIB
              </span>
            )}
          </div>

          <div className="p-3 lg:p-3.5">
            {loading ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-18 animate-pulse rounded-xl bg-white/80" />
                ))}
              </div>
            ) : antreanBerikutnya.length === 0 ? (
              <div className="rounded-xl border border-[#DDD6FE] bg-white/75 py-4 text-center">
                <p className="text-sm font-bold text-[#5B21B6] lg:text-base">
                  Belum ada antrean menunggu.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12 lg:gap-3">
                {antreanBerikutnya.map((item, index) => {
                  const isFirst = index === 0;
                  return (
                    <div
                      key={`${item.noUrut}-${index}`}
                      className={`flex items-center rounded-2xl border transition-all duration-300 ${
                        isFirst
                          ? `gap-3.5 border-2 border-[#7C3AED] bg-white p-3 shadow-[0_6px_22px_-6px_rgba(124,58,237,0.28)] sm:col-span-2 lg:col-span-4 lg:p-3.5 ${
                              nextUpHighlighted ? 'tv-slot-highlight' : ''
                            }`
                          : 'gap-3 border-[#DDD6FE] bg-white p-2.5 shadow-xs lg:col-span-2 lg:p-3'
                      }`}
                    >
                      <div
                        className={`flex shrink-0 items-center justify-center rounded-xl font-mono font-extrabold tabular-nums ${
                          isFirst
                            ? 'h-14 min-w-[74px] bg-[#FACC15] px-2 text-[clamp(1.75rem,2.7vw,2.65rem)] text-[#0F172A] shadow-xs lg:h-16 lg:min-w-[84px]'
                            : 'h-12 min-w-[54px] bg-[#EDE9FE] px-1.5 text-xl text-[#5B21B6] lg:h-14 lg:min-w-[60px] lg:text-2xl'
                        }`}
                      >
                        {formatQueueNumber(item.noUrut)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`font-extrabold uppercase ${
                            isFirst
                              ? 'text-[11px] tracking-wider text-[#6D28D9]'
                              : 'text-[10px] tracking-wide text-[#7C3AED]'
                          }`}
                        >
                          {isFirst ? 'Berikutnya (#1) · Bersiap' : `Antrean #${index + 1}`}
                        </p>
                        <p
                          className={`mt-0.5 truncate font-extrabold ${
                            isFirst
                              ? 'text-[clamp(1.05rem,1.45vw,1.45rem)] text-[#1E1B4B]'
                              : 'text-sm text-[#0F172A] lg:text-base'
                          }`}
                        >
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
