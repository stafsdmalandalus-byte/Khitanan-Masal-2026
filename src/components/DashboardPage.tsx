import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  CloudDownload,
  Copy,
  Download,
  Gift,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  Monitor,
  Printer,
  QrCode,
  RefreshCw,
  Signpost,
  Stethoscope,
  Ticket,
  Users,
} from 'lucide-react';
import {
  ensureWaH5BroadcastResetOnce,
  fetchGiftPickups,
  fetchParticipants,
  fetchSessionConfig,
  fetchWaFotoState,
  getLocalGiftPickups,
  getLocalSessionConfig,
  getLocalWaFotoState,
  isSupabaseEnabled,
  markWaFotoSent,
  resetAllWaFotoStatus,
  resetAllWaH5Status,
  saveSessionConfigAndSyncPeserta,
  saveWaFotoDriveUrl,
  saveWaFotoScan,
  subscribeGiftPickupsRealtime,
  subscribePesertaRealtime,
  subscribeWaFotoRealtime,
  syncSheetsToSupabase,
} from '../api/dataService';
import type { DriveScanSummary } from '../api/googleDriveService';
import type { GiftPickupMap, GiftPickupRecord, Participant, SessionConfigItem } from '../types';
import { getCachedParticipants, setCachedParticipants } from '../utils/cache';
import {
  LOGO_NUR_HIDAYAH,
  exportParticipantsCsv,
  formatSessionLabel,
  isCheckedIn,
  isWaSent,
  resolveParticipantSession,
} from '../utils/helpers';
import { getCompactPrintLogo } from '../utils/printLogos';
import { CheckinTab } from './CheckinTab';
import { ConsentPrintModal } from './ConsentPrintModal';
import { GiftDistributionTab } from './GiftDistributionTab';
import { AllLogosStrip, InstitutionLogo } from './InstitutionLogo';
import { MedicalControlTab } from './MedicalControlTab';
import { ADMIN_SESSION_KEY, PinLogin } from './PinLogin';
import { PWAInstallButton } from './PWAInstallButton';
import { QueueCardPrintModal } from './QueueCardPrintModal';
import { SignagePrintModal } from './SignagePrintModal';
import { useToast } from './ToastProvider';
import { WaConfirmTab } from './WaConfirmTab';

type DashboardTab = 'wa' | 'checkin' | 'medical' | 'gift';

export function DashboardPage() {
  const { showToast } = useToast();
  const [authenticated, setAuthenticated] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<DashboardTab>('wa');
  const [participants, setParticipants] = useState<Participant[]>(
    () => getCachedParticipants() ?? []
  );
  const [sessionConfig, setSessionConfig] = useState<SessionConfigItem[]>(
    () => getLocalSessionConfig()
  );
  const [giftPickups, setGiftPickups] = useState<GiftPickupMap>(() => getLocalGiftPickups());
  const [waFotoDriveUrl, setWaFotoDriveUrl] = useState<string>(() => getLocalWaFotoState().driveUrl);
  const [waFotoSentMap, setWaFotoSentMap] = useState<Record<string, boolean>>(
    () => getLocalWaFotoState().sentMap
  );
  const [waFotoScanSummary, setWaFotoScanSummary] = useState<DriveScanSummary | null>(
    () => getLocalWaFotoState().scanSummary
  );
  const [sessionDbReady, setSessionDbReady] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(() => getCachedParticipants() === null);
  const [refreshing, setRefreshing] = useState(false);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [consentModalOpen, setConsentModalOpen] = useState(false);
  const [queueCardModalOpen, setQueueCardModalOpen] = useState(false);
  const [signageModalOpen, setSignageModalOpen] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [pendingDeleteOrphans, setPendingDeleteOrphans] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const headerMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!headerMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHeaderMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [headerMenuOpen]);

  const formatNowWib = () =>
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .format(new Date())
      .replace(/\./g, ':');

  const loadData = useCallback(
    async (mode: 'initial' | 'manual' | 'silent' = 'initial') => {
      if (mode === 'manual') {
        setRefreshing(true);
      } else if (mode === 'initial' && participants.length === 0) {
        setLoading(true);
      }
      if (mode !== 'silent') {
        setError(null);
      }
      try {
        await ensureWaH5BroadcastResetOnce();
        const [list, sessionRes, giftRes, fotoRes] = await Promise.all([
          fetchParticipants(),
          fetchSessionConfig(),
          fetchGiftPickups(),
          fetchWaFotoState(),
        ]);
        setParticipants(list);
        setSessionConfig(sessionRes.config);
        setSessionDbReady(sessionRes.dbSchemaReady);
        setGiftPickups(giftRes);
        setWaFotoDriveUrl(fotoRes.driveUrl);
        setWaFotoSentMap(fotoRes.sentMap);
        setWaFotoScanSummary(fotoRes.scanSummary);
        setLastSyncedAt(formatNowWib());
        setError(null);
        if (mode === 'manual') {
          showToast({
            type: 'success',
            title: 'Data berhasil diperbarui',
            message: `${list.length} data peserta tersinkronisasi.`,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal memuat daftar peserta.';
        if (mode !== 'silent') {
          setError(message);
        }
        if (mode === 'manual') {
          showToast({
            type: 'error',
            title: 'Gagal memuat ulang data',
            message,
          });
        }
      } finally {
        setLoading(false);
        if (mode === 'manual') setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showToast]
  );

  useEffect(() => {
    if (!authenticated) return;
    getCompactPrintLogo(LOGO_NUR_HIDAYAH, 128).catch(() => {});
    loadData(participants.length > 0 ? 'silent' : 'initial');

    // Real-time push via Supabase when enabled + gentle background fallback poll
    const unsubscribe = subscribePesertaRealtime(() => {
      loadData('silent');
    });

    const unsubscribeGifts = subscribeGiftPickupsRealtime((participantId, record) => {
      setGiftPickups((prev) => {
        if (!record.claimed) {
          if (!(participantId in prev)) return prev;
          const next = { ...prev };
          delete next[participantId];
          return next;
        }
        return { ...prev, [participantId]: record };
      });
    });

    const unsubscribeFoto = subscribeWaFotoRealtime({
      onUrlChange: (url) => setWaFotoDriveUrl(url),
      onSentDelta: (participantId, sent) => {
        setWaFotoSentMap((prev) => {
          if (!sent) {
            if (!(participantId in prev)) return prev;
            const next = { ...prev };
            delete next[participantId];
            return next;
          }
          return { ...prev, [participantId]: true };
        });
      },
      onScanChange: (summary) => setWaFotoScanSummary(summary),
      onReset: () => setWaFotoSentMap({}),
    });

    const pollMs = isSupabaseEnabled ? 30000 : 15000;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadData('silent');
      }
    }, pollMs);

    return () => {
      unsubscribe();
      unsubscribeGifts();
      unsubscribeFoto();
      window.clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated, loadData]);

  const handleSyncFromSheets = async () => {
    if (!isSupabaseEnabled || syncingSheets) return;
    setSyncingSheets(true);
    try {
      const { totalSynced, newlyAdded, removedCount, deletePermissionNeeded, orphanIds } =
        await syncSheetsToSupabase();
      await loadData('silent');
      if (deletePermissionNeeded && orphanIds.length > 0) {
        setPendingDeleteOrphans(orphanIds);
        showToast({
          type: 'info',
          title: 'Sinkronisasi sebagian selesai',
          message: `${orphanIds.length} data yang sudah dihapus di Sheets masih tertahan izin hapus Supabase (${orphanIds.join(', ')}). Klik tombol salin SQL di atas.`,
        });
      } else {
        setPendingDeleteOrphans([]);
        const parts: string[] = [];
        if (newlyAdded > 0) parts.push(`${newlyAdded} baru ditambahkan`);
        if (removedCount > 0) parts.push(`${removedCount} data terhapus/ganda dibersihkan`);
        const summary =
          parts.length > 0 ? parts.join(', ') : 'seluruh data sudah cocok dengan Spreadsheet';
        showToast({
          type: 'success',
          title: 'Sinkronisasi Sheets selesai',
          message: `${totalSynced} peserta diproses (${summary}).`,
        });
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menarik data dari Sheets',
        message: err instanceof Error ? err.message : 'Periksa koneksi internet lalu coba lagi.',
      });
    } finally {
      setSyncingSheets(false);
    }
  };

  const handleCopyDeleteSql = async () => {
    const quotedIds = pendingDeleteOrphans.map((id) => `'${id.replace(/'/g, "''")}'`).join(', ');
    const sql = `drop policy if exists "Allow anon delete peserta" on public.peserta;
create policy "Allow anon delete peserta"
  on public.peserta for delete
  using (true);
grant delete on table public.peserta to anon, authenticated;
${quotedIds ? `\ndelete from public.peserta where id in (${quotedIds});` : ''}`;

    try {
      await navigator.clipboard.writeText(sql);
      showToast({
        type: 'success',
        title: 'Skrip SQL disalin',
        message:
          'Buka Supabase -> SQL Editor -> Paste -> Run, lalu klik Sync / Refresh Data di sini.',
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Gagal menyalin otomatis',
        message: 'Silakan salin skrip SQL dari file supabase_schema.sql.',
      });
    }
  };

  const handleExportCsv = () => {
    if (participants.length === 0) {
      showToast({
        type: 'info',
        title: 'Belum ada data untuk diekspor',
        message: 'Tunggu data peserta selesai dimuat terlebih dahulu.',
      });
      return;
    }
    exportParticipantsCsv(participants, sessionConfig, giftPickups);
    showToast({
      type: 'success',
      title: 'Rekap CSV berhasil diunduh',
      message: `${participants.length} data peserta siap dibuka di Excel / Google Sheets.`,
    });
  };

  const handleSaveSessionConfig = useCallback(
    async (nextConfig: SessionConfigItem[]) => {
      const res = await saveSessionConfigAndSyncPeserta(nextConfig, participants);
      setSessionConfig(nextConfig);
      setSessionDbReady(!res.sqlNeeded);
      setParticipants((prev) => {
        const next = prev.map((item) => ({
          ...item,
          sesi: formatSessionLabel(resolveParticipantSession(item, nextConfig)),
        }));
        setCachedParticipants(next);
        return next;
      });
      return res;
    },
    [participants]
  );

  const handleResetAllWaH5 = useCallback(async () => {
    await resetAllWaH5Status();
    setParticipants((prev) => {
      const next = prev.map((item) => ({ ...item, statusWaH5: 'Belum Dikirim' }));
      setCachedParticipants(next);
      return next;
    });
  }, []);

  const handleSaveWaFotoUrl = useCallback(async (url: string) => {
    const saved = await saveWaFotoDriveUrl(url);
    setWaFotoDriveUrl(saved);
    return saved;
  }, []);

  const handleSetWaFotoSent = useCallback(async (id: string, sent: boolean) => {
    setWaFotoSentMap((prev) => {
      if (!sent) {
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: true };
    });
    await markWaFotoSent(id, sent);
  }, []);

  const handleResetAllWaFoto = useCallback(async () => {
    const ids = Object.keys(waFotoSentMap);
    await resetAllWaFotoStatus(ids);
    setWaFotoSentMap({});
  }, [waFotoSentMap]);

  const handleSaveWaFotoScan = useCallback(async (summary: DriveScanSummary | null) => {
    setWaFotoScanSummary(summary);
    await saveWaFotoScan(summary);
  }, []);

  const handleUpdateLocalParticipant = useCallback((id: string, patch: Partial<Participant>) => {
    setParticipants((prev) => {
      const next = prev.map((item) => (item.id === id ? { ...item, ...patch } : item));
      setCachedParticipants(next);
      return next;
    });
  }, []);

  const handleUpdateLocalGiftPickup = useCallback((id: string, record: GiftPickupRecord) => {
    setGiftPickups((prev) => {
      if (!record.claimed) {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: record };
    });
  }, []);

  const handleLogout = () => {
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    setAuthenticated(false);
  };

  const kpi = useMemo(() => {
    let waSent = 0;
    let hadir = 0;
    let selesai = 0;
    let siapBingkisan = 0;

    for (const p of participants) {
      if (isWaSent(p.statusWa)) waSent++;
      if (isCheckedIn(p.statusKehadiran)) {
        hadir++;
        if (p.statusTindakan === 'Selesai') {
          selesai++;
          if (!giftPickups[p.id]?.claimed) {
            siapBingkisan++;
          }
        }
      }
    }

    return {
      total: participants.length,
      waSent,
      hadir,
      selesai,
      siapBingkisan,
    };
  }, [participants, giftPickups]);

  if (!authenticated) {
    return <PinLogin onSuccess={() => setAuthenticated(true)} />;
  }

  return (
    <div className="poster-canvas-bg min-h-screen text-slate-900">
      {/* Institutional Dashboard Header */}
      <header className="sticky top-0 z-30 border-b border-[#CBE5DD] bg-white/95 backdrop-blur-xs">
        <div className="flex h-1 w-full">
          <div className="h-full w-3/4 bg-[#004D40]" />
          <div className="h-full w-1/4 bg-[#F2C200]" />
        </div>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          {/* Brand Zone: Focused Title + Main Emblem */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex shrink-0 items-center">
              <InstitutionLogo variant="alandalus" className="h-9 w-9 sm:h-10 sm:w-10" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold tracking-tight text-[#004D40] sm:text-lg">
                Panel Panitia Khitan Massal 2026
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block">
                Al-Andalus Putri · Pemdes Balekambang
                {lastSyncedAt ? ` · Sinkron ${lastSyncedAt} WIB` : ''}
              </p>
            </div>
          </div>

          {/* Action Zone: Focused Live TV + Single Consolidated Menu */}
          <div className="flex shrink-0 items-center gap-2">
            <a
              href="/?mode=monitor"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#004D40] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00382F] sm:px-4 whitespace-nowrap"
            >
              <Monitor className="h-4 w-4 text-[#F2C200]" />
              <span className="hidden sm:inline">Live Monitor TV</span>
              <span className="sm:hidden">Live TV</span>
            </a>

            <div ref={headerMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setHeaderMenuOpen((v) => !v)}
                aria-expanded={headerMenuOpen}
                aria-label="Menu Panitia"
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                  headerMenuOpen
                    ? 'border-[#004D40] bg-[#004D40] text-white'
                    : 'border-[#CBE5DD] bg-white text-[#004D40] hover:bg-[#F2F9F5]'
                }`}
              >
                <Menu className="h-4 w-4" />
                <span>Menu</span>
              </button>

              {headerMenuOpen && (
                <div className="absolute top-12 right-0 z-40 w-64 overflow-hidden rounded-2xl border border-[#CBE5DD] bg-white p-1.5 text-left shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setQueueCardModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 transition-colors hover:bg-[#F2F9F5] hover:text-[#004D40]"
                  >
                    <Ticket className="h-4 w-4 shrink-0 text-[#004D40]" />
                    <span>Cetak No. Antrean (1–120)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setSignageModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 transition-colors hover:bg-[#F2F9F5] hover:text-[#004D40]"
                  >
                    <Signpost className="h-4 w-4 shrink-0 text-[#004D40]" />
                    <span>Cetak Papan Petunjuk A4</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setConsentModalOpen(true);
                    }}
                    disabled={loading || participants.length === 0}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 transition-colors hover:bg-[#F2F9F5] hover:text-[#004D40] disabled:opacity-45"
                  >
                    <Printer className="h-4 w-4 shrink-0 text-[#004D40]" />
                    <span>Cetak Form Persetujuan</span>
                  </button>

                  {isSupabaseEnabled ? (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        handleSyncFromSheets();
                      }}
                      disabled={syncingSheets}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 transition-colors hover:bg-[#F2F9F5] hover:text-[#004D40] disabled:opacity-50"
                    >
                      {syncingSheets ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#0F5132]" />
                      ) : (
                        <CloudDownload className="h-4 w-4 shrink-0 text-[#0F5132]" />
                      )}
                      <span>Tarik Data Sheets</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        loadData('manual');
                      }}
                      disabled={refreshing || loading}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 transition-colors hover:bg-[#F2F9F5] hover:text-[#004D40] disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-4 w-4 shrink-0 text-[#0F5132] ${refreshing ? 'animate-spin' : ''}`}
                      />
                      <span>Refresh Data</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      handleExportCsv();
                    }}
                    disabled={loading || participants.length === 0}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 transition-colors hover:bg-[#F2F9F5] hover:text-[#004D40] disabled:opacity-45"
                  >
                    <Download className="h-4 w-4 shrink-0 text-[#D97706]" />
                    <span>Export CSV</span>
                  </button>

                  <div className="px-1 py-1 empty:hidden">
                    <PWAInstallButton className="w-full justify-start" />
                  </div>

                  <div className="my-1 border-t border-slate-100" />

                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      handleLogout();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold text-red-700 transition-colors hover:bg-red-50"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    <span>Kunci Panel</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Desktop Unified 7-Logo Sub-Strip Inside Header */}
        <div className="poster-strip-bg hidden border-t border-[#CBE5DD]/80 sm:block">
          <div className="mx-auto flex max-w-7xl items-center justify-center px-6 py-2">
            <AllLogosStrip surface="light" size="xs" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
        {/* Initial Empty Supabase Helper Banner */}
        {isSupabaseEnabled && !loading && participants.length === 0 && !error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-sm text-[#064E3B]">
            <p className="font-medium">
              Database cepat masih kosong. Klik tombol di kanan untuk menarik seluruh pendaftar dari
              Google Sheets sekarang.
            </p>
            <button
              type="button"
              onClick={handleSyncFromSheets}
              disabled={syncingSheets}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-[#0F5132] px-4 py-2 text-xs font-bold text-white hover:bg-[#064E3B] disabled:opacity-60 whitespace-nowrap"
            >
              {syncingSheets ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CloudDownload className="h-4 w-4" />
              )}
              Tarik Data Awal dari Sheets
            </button>
          </div>
        )}

        {/* Helper Banner when deleted rows in Sheets still need Supabase DELETE permission */}
        {pendingDeleteOrphans.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs text-amber-950 sm:text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-bold">
                Ditemukan {pendingDeleteOrphans.length} data yang sudah dihapus di Spreadsheet (
                <span className="font-mono">{pendingDeleteOrphans.join(', ')}</span>)
              </p>
              <p className="mt-0.5 text-xs text-amber-800">
                Supabase belum diberi izin hapus otomatis. Klik tombol di kanan lalu jalankan sekali
                di Supabase → SQL Editor.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyDeleteSql}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#004D40] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#00382F] whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5 text-[#F2C200]" />
              Salin Skrip SQL Pembersih
            </button>
          </div>
        )}

        {/* Error Notice */}
        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-800">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => loadData('manual')}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* Mini KPI Bar (Ringkasan Cepat) */}
        <section
          aria-label="Ringkasan Cepat"
          className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
        >
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500">Total Peserta</p>
              <Users className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-2 font-mono text-2xl font-extrabold text-slate-900 tabular-nums sm:text-3xl">
              {loading ? '—' : kpi.total}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500">WA Terkirim</p>
              <MessageCircle className="h-4 w-4 text-[#16A34A]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <p className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums sm:text-3xl">
                {loading ? '—' : kpi.waSent}
              </p>
              {!loading && kpi.total > 0 && (
                <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
                  {Math.round((kpi.waSent / kpi.total) * 100)}%
                </span>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500">Sudah Hadir</p>
              <ClipboardCheck className="h-4 w-4 text-[#D97706]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <p className="font-mono text-2xl font-extrabold text-[#064E3B] tabular-nums sm:text-3xl">
                {loading ? '—' : kpi.hadir}
              </p>
              {!loading && kpi.total > 0 && (
                <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
                  / {kpi.total}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500">Selesai Ditangani</p>
              <CheckCircle2 className="h-4 w-4 text-[#0F5132]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <p className="font-mono text-2xl font-extrabold text-[#0F5132] tabular-nums sm:text-3xl">
                {loading ? '—' : kpi.selesai}
              </p>
              {!loading && kpi.hadir > 0 && (
                <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                  {Math.round((kpi.selesai / kpi.hadir) * 100)}%
                </span>
              )}
            </div>
          </div>
        </section>

        {/* 4 Main Navigation Tabs */}
        <nav
          aria-label="Navigasi Panitia"
          className="grid grid-cols-1 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {(
            [
              {
                id: 'wa',
                label: 'Kirim WA Konfirmasi',
                icon: MessageCircle,
                badge: 0,
              },
              {
                id: 'checkin',
                label: 'Registrasi Hari H (Check-in)',
                icon: QrCode,
                badge: 0,
              },
              {
                id: 'medical',
                label: 'Kontrol Tindakan Medis',
                icon: Stethoscope,
                badge: 0,
              },
              {
                id: 'gift',
                label: 'Pembagian Bingkisan',
                icon: Gift,
                badge: kpi.siapBingkisan,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#004D40] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-[#EEF7F4] hover:text-[#004D40]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#F2C200]' : 'text-slate-400'}`} />
                <span className="truncate">{tab.label}</span>
                {tab.badge > 0 && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${
                      active ? 'bg-[#F2C200] text-[#004D40]' : 'bg-emerald-100 text-[#064E3B]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Active Tab Content */}
        <section>
          {activeTab === 'wa' && (
            <WaConfirmTab
              participants={participants}
              loading={loading}
              sessionConfig={sessionConfig}
              sessionDbReady={sessionDbReady}
              onSaveSessionConfig={handleSaveSessionConfig}
              onResetAllWaH5={handleResetAllWaH5}
              waFotoDriveUrl={waFotoDriveUrl}
              waFotoSentMap={waFotoSentMap}
              waFotoScanSummary={waFotoScanSummary}
              onSaveWaFotoUrl={handleSaveWaFotoUrl}
              onSaveWaFotoScan={handleSaveWaFotoScan}
              onSetWaFotoSent={handleSetWaFotoSent}
              onResetAllWaFoto={handleResetAllWaFoto}
              onUpdateLocalParticipant={handleUpdateLocalParticipant}
            />
          )}

          {activeTab === 'checkin' && (
            <CheckinTab
              participants={participants}
              sessionConfig={sessionConfig}
              onUpdateLocalParticipant={handleUpdateLocalParticipant}
              onRefreshAll={() => loadData('silent')}
            />
          )}

          {activeTab === 'medical' && (
            <MedicalControlTab
              participants={participants}
              loading={loading}
              sessionConfig={sessionConfig}
              onUpdateLocalParticipant={handleUpdateLocalParticipant}
            />
          )}

          {activeTab === 'gift' && (
            <GiftDistributionTab
              participants={participants}
              loading={loading}
              sessionConfig={sessionConfig}
              giftPickups={giftPickups}
              onUpdateLocalGiftPickup={handleUpdateLocalGiftPickup}
            />
          )}
        </section>
      </main>

      <ConsentPrintModal
        open={consentModalOpen}
        participants={participants}
        sessionConfig={sessionConfig}
        onClose={() => setConsentModalOpen(false)}
      />

      <QueueCardPrintModal
        open={queueCardModalOpen}
        onClose={() => setQueueCardModalOpen(false)}
      />

      <SignagePrintModal
        open={signageModalOpen}
        onClose={() => setSignageModalOpen(false)}
      />
    </div>
  );
}
