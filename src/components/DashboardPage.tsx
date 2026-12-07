import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  LogOut,
  MessageCircle,
  Monitor,
  QrCode,
  RefreshCw,
  Stethoscope,
  Users,
} from 'lucide-react';
import { fetchParticipants } from '../api/gasApi';
import type { Participant } from '../types';
import { exportParticipantsCsv, isCheckedIn, isWaSent } from '../utils/helpers';
import { CheckinTab } from './CheckinTab';
import { InstitutionLogo, PartnerLogosStrip } from './InstitutionLogo';
import { MedicalControlTab } from './MedicalControlTab';
import { ADMIN_SESSION_KEY, PinLogin } from './PinLogin';
import { useToast } from './ToastProvider';
import { WaConfirmTab } from './WaConfirmTab';

type DashboardTab = 'wa' | 'checkin' | 'medical';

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
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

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
      } else if (mode === 'initial') {
        setLoading(true);
      }
      if (mode !== 'silent') {
        setError(null);
      }
      try {
        const list = await fetchParticipants();
        setParticipants(list);
        setLastSyncedAt(formatNowWib());
        setError(null);
        if (mode === 'manual') {
          showToast({
            type: 'success',
            title: 'Data berhasil diperbarui',
            message: `${list.length} data peserta tersinkronisasi dari server.`,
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
        if (mode === 'initial') setLoading(false);
        if (mode === 'manual') setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (!authenticated) return;
    loadData('initial');

    // Silent auto-sync every 15s while tab is visible so registration & medical desks stay aligned
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadData('silent');
      }
    }, 15000);

    return () => window.clearInterval(interval);
  }, [authenticated, loadData]);

  const handleExportCsv = () => {
    if (participants.length === 0) {
      showToast({
        type: 'info',
        title: 'Belum ada data untuk diekspor',
        message: 'Tunggu data peserta selesai dimuat terlebih dahulu.',
      });
      return;
    }
    exportParticipantsCsv(participants);
    showToast({
      type: 'success',
      title: 'Rekap CSV berhasil diunduh',
      message: `${participants.length} data peserta siap dibuka di Excel / Google Sheets.`,
    });
  };

  const handleUpdateLocalParticipant = useCallback((id: string, patch: Partial<Participant>) => {
    setParticipants((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  }, []);

  const handleLogout = () => {
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    setAuthenticated(false);
  };

  const kpi = useMemo(() => {
    let waSent = 0;
    let hadir = 0;
    let selesai = 0;

    for (const p of participants) {
      if (isWaSent(p.statusWa)) waSent++;
      if (isCheckedIn(p.statusKehadiran)) {
        hadir++;
        if (p.statusTindakan === 'Selesai') selesai++;
      }
    }

    return {
      total: participants.length,
      waSent,
      hadir,
      selesai,
    };
  }, [participants]);

  if (!authenticated) {
    return <PinLogin onSuccess={() => setAuthenticated(true)} />;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Institutional Dashboard Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          {/* Brand Zone: Al-Andalus + Kab. Bogor + Title */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex shrink-0 items-center gap-2">
              <InstitutionLogo variant="alandalus" className="h-9 w-9 sm:h-10 sm:w-10" />
              <InstitutionLogo variant="bogor" className="hidden h-9 w-9 sm:block sm:h-10 sm:w-10" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold tracking-tight text-[#064E3B] sm:text-lg">
                Panel Panitia Khitan Massal 2026
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block">
                Pesantren Islam Internasional Al-Andalus Putri · 28 Desember 2026
                {lastSyncedAt ? ` · Auto-sinkron ${lastSyncedAt} WIB` : ''}
              </p>
            </div>
          </div>

          {/* Action Zone */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={loading || participants.length === 0}
              title="Unduh Rekap Laporan CSV (Excel)"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 sm:px-3.5 whitespace-nowrap"
            >
              <Download className="h-4 w-4 text-[#D97706]" />
              <span className="hidden md:inline">Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => loadData('manual')}
              disabled={refreshing || loading}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 sm:px-3.5 whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 text-[#0F5132] ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh Data</span>
            </button>

            <a
              href="/?mode=monitor"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#0F5132] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#064E3B] sm:px-4 whitespace-nowrap"
            >
              <Monitor className="h-4 w-4 text-amber-300" />
              <span className="hidden sm:inline">Buka Live Monitor TV</span>
              <span className="sm:hidden">Live TV</span>
            </a>

            <button
              type="button"
              onClick={handleLogout}
              title="Kunci Panel Panitia"
              aria-label="Kunci Panel Panitia"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Desktop Partner Logos Sub-Strip Inside Header */}
        <div className="hidden border-t border-slate-100 bg-slate-50/70 sm:block">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-2">
            <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase whitespace-nowrap">
              Mitra &amp; Penyelenggara Bersama
            </span>
            <PartnerLogosStrip surface="light" size="sm" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 sm:py-6">
        {/* Mobile Partner Logos Strip (Non-sticky to preserve mobile viewport space) */}
        <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 sm:hidden">
          <PartnerLogosStrip surface="light" size="sm" showCaption />
        </div>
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

        {/* 3 Main Navigation Tabs */}
        <nav
          aria-label="Navigasi Panitia"
          className="grid grid-cols-1 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 sm:grid-cols-3"
        >
          {(
            [
              {
                id: 'wa',
                label: 'Kirim WA Konfirmasi',
                icon: MessageCircle,
              },
              {
                id: 'checkin',
                label: 'Registrasi Hari H (Check-in)',
                icon: QrCode,
              },
              {
                id: 'medical',
                label: 'Kontrol Tindakan Medis',
                icon: Stethoscope,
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
                    ? 'bg-[#0F5132] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-amber-300' : 'text-slate-400'}`} />
                <span className="truncate">{tab.label}</span>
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
              onUpdateLocalParticipant={handleUpdateLocalParticipant}
            />
          )}

          {activeTab === 'checkin' && (
            <CheckinTab
              participants={participants}
              onUpdateLocalParticipant={handleUpdateLocalParticipant}
              onRefreshAll={() => loadData('silent')}
            />
          )}

          {activeTab === 'medical' && (
            <MedicalControlTab
              participants={participants}
              loading={loading}
              onUpdateLocalParticipant={handleUpdateLocalParticipant}
            />
          )}
        </section>
      </main>
    </div>
  );
}
