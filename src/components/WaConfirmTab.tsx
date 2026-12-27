import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  ExternalLink,
  Loader2,
  MessageCircle,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { markWaH5Sent, markWaSent } from '../api/dataService';
import type { Participant, SessionConfigItem, SessionId } from '../types';
import {
  buildBalancedSessionConfig,
  buildWhatsappH5Url,
  buildWhatsappUrl,
  isWaSent,
  normalizeWaPhone,
  resolveParticipantSession,
} from '../utils/helpers';
import { ConfirmModal } from './ConfirmModal';
import { useToast } from './ToastProvider';

interface WaConfirmTabProps {
  participants: Participant[];
  loading: boolean;
  sessionConfig: SessionConfigItem[];
  sessionDbReady: boolean;
  onSaveSessionConfig: (
    nextConfig: SessionConfigItem[]
  ) => Promise<{ savedToDb: boolean; sqlNeeded: boolean }>;
  onResetAllWaH5?: () => Promise<void>;
  onUpdateLocalParticipant: (id: string, patch: Partial<Participant>) => void;
}

type WaMode = 'awal' | 'h5';
type WaFilter = 'semua' | 'belum' | 'terkirim';
type SessionFilter = 'semua' | SessionId;

const SESSION_SQL_SNIPPET = `alter table public.peserta
  add column if not exists sesi text not null default '',
  add column if not exists status_wa_h5 text not null default 'Belum Dikirim';

create table if not exists public.pengaturan_sesi (
  id text primary key,
  config jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.pengaturan_sesi enable row level security;
drop policy if exists "Allow anon read pengaturan_sesi" on public.pengaturan_sesi;
create policy "Allow anon read pengaturan_sesi" on public.pengaturan_sesi for select using (true);
drop policy if exists "Allow anon insert pengaturan_sesi" on public.pengaturan_sesi;
create policy "Allow anon insert pengaturan_sesi" on public.pengaturan_sesi for insert with check (true);
drop policy if exists "Allow anon update pengaturan_sesi" on public.pengaturan_sesi;
create policy "Allow anon update pengaturan_sesi" on public.pengaturan_sesi for update using (true) with check (true);
grant select, insert, update on table public.pengaturan_sesi to anon, authenticated;`;

export function WaConfirmTab({
  participants,
  loading,
  sessionConfig,
  sessionDbReady,
  onSaveSessionConfig,
  onResetAllWaH5,
  onUpdateLocalParticipant,
}: WaConfirmTabProps) {
  const { showToast } = useToast();
  const [waMode, setWaMode] = useState<WaMode>('awal');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<WaFilter>('semua');
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>('semua');
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [resendTarget, setResendTarget] = useState<Participant | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resettingWaH5, setResettingWaH5] = useState(false);

  // Editable session schedule draft for H-5 setup
  const [draftSessions, setDraftSessions] = useState<SessionConfigItem[]>(sessionConfig);
  const [showSessionEditor, setShowSessionEditor] = useState(true);
  const [savingSessions, setSavingSessions] = useState(false);

  useEffect(() => {
    setDraftSessions(sessionConfig);
  }, [sessionConfig]);

  // Map participant ID -> resolved session based on active/draft config
  const activeSessions = waMode === 'h5' ? draftSessions : sessionConfig;

  const participantSessionMap = useMemo(() => {
    const map = new Map<string, SessionConfigItem>();
    for (const p of participants) {
      map.set(p.id, resolveParticipantSession(p, activeSessions));
    }
    return map;
  }, [participants, activeSessions]);

  const sessionCounts = useMemo(() => {
    const map: Record<SessionId, number> = { 1: 0, 2: 0 };
    for (const p of participants) {
      const s = participantSessionMap.get(p.id);
      if (s && s.id in map) map[s.id]++;
    }
    return map;
  }, [participants, participantSessionMap]);

  const getSentState = (p: Participant) =>
    waMode === 'h5' ? isWaSent(p.statusWaH5) : isWaSent(p.statusWa);

  const counts = useMemo(() => {
    let terkirim = 0;
    for (const p of participants) {
      const sent = waMode === 'h5' ? isWaSent(p.statusWaH5) : isWaSent(p.statusWa);
      if (sent) terkirim++;
    }
    return {
      semua: participants.length,
      terkirim,
      belum: participants.length - terkirim,
    };
  }, [participants, waMode]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return participants.filter((p) => {
      const sent = waMode === 'h5' ? isWaSent(p.statusWaH5) : isWaSent(p.statusWa);
      if (filter === 'terkirim' && !sent) return false;
      if (filter === 'belum' && sent) return false;

      if (sessionFilter !== 'semua') {
        const s = participantSessionMap.get(p.id);
        if (!s || s.id !== sessionFilter) return false;
      }

      if (!q) return true;
      return (
        p.namaAnak.toLowerCase().includes(q) ||
        p.namaAyah.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.wa.toLowerCase().includes(q)
      );
    });
  }, [participants, waMode, search, filter, sessionFilter, participantSessionMap]);

  const openWhatsappTab = (waUrl: string) => {
    const anchor = document.createElement('a');
    anchor.href = waUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const handleCopyCardLink = async (peserta: Participant) => {
    const cardUrl = `${window.location.origin}/?id=${encodeURIComponent(peserta.id)}`;
    try {
      await navigator.clipboard.writeText(cardUrl);
      showToast({
        type: 'success',
        title: 'Tautan kartu disalin',
        message: `Link kartu ${peserta.namaAnak} (${peserta.id}) siap ditempel.`,
      });
    } catch {
      showToast({
        type: 'info',
        title: 'Salin tautan manual',
        message: cardUrl,
      });
    }
  };

  const handleCopySqlSnippet = async () => {
    try {
      await navigator.clipboard.writeText(SESSION_SQL_SNIPPET);
      showToast({
        type: 'success',
        title: 'Skrip SQL Sesi disalin',
        message: 'Buka Supabase Dashboard → SQL Editor → tempel lalu klik Run.',
      });
    } catch {
      showToast({
        type: 'info',
        title: 'Salin dari file supabase_schema.sql',
        message: 'Jalankan bagian Pembaruan Pengaturan 2 Sesi di SQL Editor Supabase.',
      });
    }
  };

  const handleAutoBalanceSessions = () => {
    const balanced = buildBalancedSessionConfig(participants, draftSessions);
    setDraftSessions(balanced);
    showToast({
      type: 'success',
      title: 'Pembagian 2 Sesi diratakan otomatis',
      message: `${participants.length} peserta dibagi merata per urutan ID. Klik "Simpan Sesi" untuk mengunci jadwal.`,
    });
  };

  const handleSaveSessions = async () => {
    if (savingSessions) return;
    setSavingSessions(true);
    try {
      const res = await onSaveSessionConfig(draftSessions);
      if (res.sqlNeeded) {
        showToast({
          type: 'info',
          title: 'Tersimpan di browser (Perlu update SQL database)',
          message:
            'Jadwal 2 sesi sudah aktif di perangkat ini. Untuk simpan ke database Supabase lintas HP, jalankan skrip SQL pembaruan.',
        });
      } else {
        showToast({
          type: 'success',
          title: 'Pengaturan 2 Sesi tersimpan ke Database',
          message: `Jadwal Sesi 1–2 berhasil diterapkan untuk seluruh ${participants.length} peserta.`,
        });
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menyimpan pengaturan sesi',
        message: err instanceof Error ? err.message : 'Periksa koneksi internet lalu coba lagi.',
      });
    } finally {
      setSavingSessions(false);
    }
  };

  const handleConfirmResetWaH5 = async () => {
    if (!onResetAllWaH5 || resettingWaH5) return;
    setResettingWaH5(true);
    try {
      await onResetAllWaH5();
      setResetConfirmOpen(false);
      setFilter('semua');
      showToast({
        type: 'success',
        title: 'Status WA Info Sesi direset',
        message: 'Seluruh status peserta dikembalikan ke Belum Dikirim dan siap dikirim ulang.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal mereset status WA Info Sesi',
        message: err instanceof Error ? err.message : 'Periksa koneksi internet lalu coba lagi.',
      });
    } finally {
      setResettingWaH5(false);
    }
  };

  const updateDraftSessionField = (
    id: SessionId,
    field: 'jam' | 'minUrutDaftar' | 'maxUrutDaftar',
    value: string
  ) => {
    setDraftSessions((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (field === 'jam') {
          return { ...item, jam: value };
        }
        if (field === 'minUrutDaftar') {
          const parsed = parseInt(value.replace(/\D/g, ''), 10);
          return { ...item, minUrutDaftar: Number.isFinite(parsed) && parsed > 0 ? parsed : 1 };
        }
        const cleaned = value.trim();
        if (!cleaned) return { ...item, maxUrutDaftar: null };
        const parsed = parseInt(cleaned.replace(/\D/g, ''), 10);
        return { ...item, maxUrutDaftar: Number.isFinite(parsed) && parsed > 0 ? parsed : null };
      })
    );
  };

  const executeSendWa = async (peserta: Participant) => {
    const phone = normalizeWaPhone(peserta.wa);
    if (!phone) {
      showToast({
        type: 'error',
        title: 'Nomor WhatsApp tidak valid',
        message: `Peserta ${peserta.namaAnak} belum memiliki nomor WA yang valid.`,
      });
      return;
    }

    const assignedSession =
      participantSessionMap.get(peserta.id) ?? resolveParticipantSession(peserta, sessionConfig);
    const waUrl =
      waMode === 'h5'
        ? buildWhatsappH5Url(peserta, assignedSession)
        : buildWhatsappUrl(peserta);

    const previousStatus = waMode === 'h5' ? peserta.statusWaH5 : peserta.statusWa;
    setSendingId(peserta.id);
    setResendTarget(null);

    // Open WhatsApp synchronously within click gesture so iOS Safari never blocks the tab
    openWhatsappTab(waUrl);
    if (waMode === 'h5') {
      onUpdateLocalParticipant(peserta.id, { statusWaH5: 'Terkirim' });
    } else {
      onUpdateLocalParticipant(peserta.id, { statusWa: 'Terkirim' });
    }

    try {
      if (waMode === 'h5') {
        await markWaH5Sent(peserta.id);
        showToast({
          type: 'success',
          title: `WA Info ${assignedSession.nama} ditandai terkirim`,
          message: `Jadwal ${assignedSession.nama} (${assignedSession.jam}) untuk ${peserta.namaAnak} tersimpan.`,
          actionLabel: 'Buka WhatsApp lagi',
          actionHref: waUrl,
        });
      } else {
        await markWaSent(peserta.id);
        showToast({
          type: 'success',
          title: 'Konfirmasi WA ditandai terkirim',
          message: `Status konfirmasi ananda ${peserta.namaAnak} telah disimpan.`,
          actionLabel: 'Buka WhatsApp lagi',
          actionHref: waUrl,
        });
      }
    } catch (err) {
      if (waMode === 'h5') {
        onUpdateLocalParticipant(peserta.id, { statusWaH5: previousStatus });
      } else {
        onUpdateLocalParticipant(peserta.id, { statusWa: previousStatus });
      }
      showToast({
        type: 'error',
        title: 'Gagal menyimpan status WA ke server',
        message: err instanceof Error ? err.message : 'Periksa koneksi internet lalu coba klik ulang.',
      });
    } finally {
      setSendingId(null);
    }
  };

  const handleSendClick = (peserta: Participant) => {
    if (getSentState(peserta)) {
      setResendTarget(peserta);
    } else {
      executeSendWa(peserta);
    }
  };

  return (
    <div className="space-y-4">
      {/* Mode Switcher: WA Kartu Awal vs WA Info Sesi */}
      <div className="inline-flex w-full rounded-2xl border border-[#CBE5DD] bg-white p-1.5 sm:w-auto">
        <div className="grid w-full grid-cols-2 gap-1.5 sm:w-auto">
          <button
            type="button"
            onClick={() => setWaMode('awal')}
            className={`flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              waMode === 'awal'
                ? 'bg-[#004D40] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <MessageCircle className={`h-4 w-4 shrink-0 ${waMode === 'awal' ? 'text-[#F2C200]' : ''}`} />
            <span>WA Kartu Awal</span>
          </button>
          <button
            type="button"
            onClick={() => setWaMode('h5')}
            className={`flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              waMode === 'h5'
                ? 'bg-[#004D40] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <CalendarClock className={`h-4 w-4 shrink-0 ${waMode === 'h5' ? 'text-[#F2C200]' : ''}`} />
            <span>WA Info Sesi</span>
          </button>
        </div>
      </div>

      {/* H-5 Session Configurator Panel */}
      {waMode === 'h5' && (
        <section className="rounded-2xl border border-[#CBE5DD] bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECF8F5] text-[#004D40]">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-extrabold text-[#004D40]">
                Atur 2 Sesi Penanganan
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onResetAllWaH5 && (
                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(true)}
                  disabled={resettingWaH5 || counts.terkirim === 0}
                  title="Kembalikan seluruh status WA Info Sesi menjadi Belum Dikirim"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Status Kirim
                </button>
              )}

              <button
                type="button"
                onClick={handleAutoBalanceSessions}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#D97706]" />
                Bagi Rata ({participants.length})
              </button>

              <button
                type="button"
                onClick={handleSaveSessions}
                disabled={savingSessions}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#004D40] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#00382F] disabled:opacity-60 whitespace-nowrap"
              >
                {savingSessions ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5 text-[#F2C200]" />
                )}
                Simpan Sesi
              </button>

              <button
                type="button"
                onClick={() => setShowSessionEditor((prev) => !prev)}
                className="min-h-[36px] rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                {showSessionEditor ? 'Tutup' : 'Ubah'}
              </button>
            </div>
          </div>

          {!sessionDbReady && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 shrink-0 text-[#D97706]" />
                <span>
                  Kolom <code className="font-mono font-bold">sesi</code> &amp;{' '}
                  <code className="font-mono font-bold">status_wa_h5</code> belum ada di Supabase.
                  Tetap bisa dipakai sekarang, atau jalankan SQL agar tersinkron di semua HP panitia.
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopySqlSnippet}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#004D40] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#00382F] whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5 text-[#F2C200]" />
                Salin Skrip SQL
              </button>
            </div>
          )}

          {showSessionEditor && (
            <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {draftSessions.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/75 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#004D40]">{s.nama}</span>
                    <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-[#004D40] ring-1 ring-slate-200 tabular-nums">
                      {sessionCounts[s.id]} anak
                    </span>
                  </div>

                  <div className="mt-2 space-y-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500">
                        Jam Sesi
                      </label>
                      <input
                        type="text"
                        value={s.jam}
                        onChange={(e) => updateDraftSessionField(s.id, 'jam', e.target.value)}
                        className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-[#004D40] focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500">
                          Dari No. ID
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={s.minUrutDaftar}
                          onChange={(e) =>
                            updateDraftSessionField(s.id, 'minUrutDaftar', e.target.value)
                          }
                          className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums focus:border-[#004D40] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500">
                          Sampai No.
                        </label>
                        <input
                          type="number"
                          min={1}
                          placeholder="dst."
                          value={s.maxUrutDaftar ?? ''}
                          onChange={(e) =>
                            updateDraftSessionField(s.id, 'maxUrutDaftar', e.target.value)
                          }
                          className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs font-bold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 tabular-nums focus:border-[#004D40] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Toolbar: Search, Session Filter & Status Filter */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama anak, nama ayah, atau ID peserta..."
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#004D40] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#004D40]/15"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
            {(
              [
                { key: 'semua', label: 'Semua', count: counts.semua },
                { key: 'belum', label: 'Belum Dikirim', count: counts.belum },
                { key: 'terkirim', label: 'Terkirim', count: counts.terkirim },
              ] as const
            ).map((item) => {
              const active = filter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilter(item.key)}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-[#004D40] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}{' '}
                  <span className="ml-1 font-mono tabular-nums opacity-75">({item.count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Filter by Session 1–2 */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 pt-2.5">
          <span className="shrink-0 text-[11px] font-bold text-slate-400 uppercase">Filter Sesi:</span>
          <button
            type="button"
            onClick={() => setSessionFilter('semua')}
            className={`min-h-[32px] shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              sessionFilter === 'semua'
                ? 'bg-[#004D40] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Semua ({participants.length})
          </button>
          {activeSessions.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSessionFilter(s.id)}
              className={`min-h-[32px] shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                sessionFilter === s.id
                  ? 'bg-[#004D40] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {s.nama} ({sessionCounts[s.id]})
            </button>
          ))}
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="divide-y divide-slate-100">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center justify-between gap-4 p-4">
                <div className="space-y-2">
                  <div className="h-4 w-44 animate-pulse rounded bg-slate-200" />
                  <div className="h-3 w-64 animate-pulse rounded bg-slate-100" />
                </div>
                <div className="flex gap-2">
                  <div className="h-9 w-24 animate-pulse rounded-lg bg-slate-100" />
                  <div className="h-9 w-24 animate-pulse rounded-lg bg-emerald-50" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <UserCheck className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-base font-bold text-slate-800">Tidak ada peserta ditemukan</p>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-500">
                    <th className="px-4 py-3.5">ID</th>
                    <th className="px-4 py-3.5">Nama Anak</th>
                    <th className="px-4 py-3.5">Nama Ayah / Wali</th>
                    <th className="px-4 py-3.5">No. WhatsApp</th>
                    <th className="px-4 py-3.5">Jadwal Sesi</th>
                    <th className="px-4 py-3.5">
                      {waMode === 'h5' ? 'Status WA Sesi' : 'Status WA Awal'}
                    </th>
                    <th className="px-4 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((peserta) => {
                    const sent = getSentState(peserta);
                    const isSending = sendingId === peserta.id;
                    const session =
                      participantSessionMap.get(peserta.id) ??
                      resolveParticipantSession(peserta, activeSessions);

                    return (
                      <tr key={peserta.id} className="transition-colors hover:bg-slate-50/80">
                        <td className="px-4 py-3.5 font-mono text-xs font-bold text-[#004D40] tabular-nums whitespace-nowrap">
                          {peserta.id}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-slate-900">
                          {peserta.namaAnak || '-'}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">{peserta.namaAyah || '-'}</td>
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {peserta.wa || '-'}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#CBE5DD] bg-[#ECF8F5] px-2 py-0.5 text-[11px] font-bold text-[#004D40]">
                            {session.nama}
                            <span className="font-normal text-slate-600">· {session.jam}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {sent ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#004D40]">
                              <CheckCircle2 className="h-4 w-4 shrink-0" />
                              Terkirim
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D97706]">
                              <Clock className="h-4 w-4 shrink-0" />
                              Belum Dikirim
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyCardLink(peserta)}
                              title="Salin tautan Kartu Digital"
                              aria-label={`Salin link kartu ${peserta.namaAnak}`}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <a
                              href={`/?id=${encodeURIComponent(peserta.id)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Lihat Kartu
                            </a>
                            <button
                              type="button"
                              onClick={() => handleSendClick(peserta)}
                              disabled={isSending}
                              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-colors disabled:opacity-60 whitespace-nowrap ${
                                sent
                                  ? 'bg-[#004D40] hover:bg-[#00382F]'
                                  : 'bg-[#16A34A] hover:bg-[#15803D]'
                              }`}
                            >
                              {isSending ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <MessageCircle className="h-3.5 w-3.5" />
                              )}
                              {waMode === 'h5'
                                ? sent
                                  ? 'Kirim Ulang Sesi'
                                  : 'Kirim Info Sesi'
                                : sent
                                  ? 'Kirim Ulang WA'
                                  : 'Kirim WA'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card View */}
          <div className="space-y-3 md:hidden">
            {filtered.map((peserta) => {
              const sent = getSentState(peserta);
              const isSending = sendingId === peserta.id;
              const session =
                participantSessionMap.get(peserta.id) ??
                resolveParticipantSession(peserta, activeSessions);

              return (
                <article
                  key={peserta.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-base font-bold text-slate-900">
                        {peserta.namaAnak || '-'}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-[#004D40] tabular-nums">
                          {peserta.id}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{session.nama}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{session.jam}</span>
                      </p>
                    </div>
                    {sent ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#004D40]">
                        <CheckCircle2 className="h-4 w-4" />
                        Terkirim
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#D97706]">
                        <Clock className="h-4 w-4" />
                        Belum
                      </span>
                    )}
                  </div>

                  <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    <p>
                      <span className="text-slate-400">Ayah/Wali: </span>
                      <span className="font-medium text-slate-800">{peserta.namaAyah || '-'}</span>
                    </p>
                    <p>
                      <span className="text-slate-400">No. WA: </span>
                      <span className="font-mono font-medium text-slate-800 tabular-nums">
                        {peserta.wa || '-'}
                      </span>
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyCardLink(peserta)}
                      title="Salin tautan kartu"
                      aria-label={`Salin link kartu ${peserta.namaAnak}`}
                      className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <a
                      href={`/?id=${encodeURIComponent(peserta.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Lihat Kartu
                    </a>
                    <button
                      type="button"
                      onClick={() => handleSendClick(peserta)}
                      disabled={isSending}
                      className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-60 ${
                        sent
                          ? 'bg-[#004D40] hover:bg-[#00382F]'
                          : 'bg-[#16A34A] hover:bg-[#15803D]'
                      }`}
                    >
                      {isSending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <MessageCircle className="h-3.5 w-3.5" />
                      )}
                      {waMode === 'h5'
                        ? sent
                          ? 'Ulang Sesi'
                          : 'Kirim Sesi'
                        : sent
                          ? 'Kirim Ulang'
                          : 'Kirim WA'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Confirmation Modal for Re-sending WA */}
      <ConfirmModal
        open={Boolean(resendTarget)}
        title={
          waMode === 'h5'
            ? 'Kirim Ulang WA Info Sesi?'
            : 'Kirim Ulang Konfirmasi WhatsApp?'
        }
        description={
          resendTarget
            ? waMode === 'h5'
              ? `Pesan jadwal sesi untuk ananda ${resendTarget.namaAnak} (${resendTarget.id}) sebelumnya sudah berstatus Terkirim. Apakah Anda ingin mengirim ulang?`
              : `Pesan konfirmasi untuk ananda ${resendTarget.namaAnak} (${resendTarget.id}) sebelumnya sudah berstatus Terkirim. Apakah Anda ingin mengirim ulang?`
            : ''
        }
        confirmLabel={waMode === 'h5' ? 'Ya, Kirim Ulang Info Sesi' : 'Ya, Kirim Ulang WA'}
        variant="primary"
        loading={Boolean(sendingId)}
        onCancel={() => setResendTarget(null)}
        onConfirm={() => {
          if (resendTarget) executeSendWa(resendTarget);
        }}
      />

      {/* Confirmation Modal for Bulk Reset of WA Info Sesi Status */}
      <ConfirmModal
        open={resetConfirmOpen}
        title="Reset Semua Status WA Info Sesi?"
        description="Seluruh status WA Info Sesi peserta akan dikembalikan ke Belum Dikirim agar panitia dapat mengirim ulang pembaruan jadwal (Sesi 1: 07.00 & Sesi 2: 09.30 WIB) tanpa ada yang terlewat."
        confirmLabel="Ya, Reset Status Kirim"
        variant="danger"
        loading={resettingWaH5}
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={handleConfirmResetWaH5}
      />
    </div>
  );
}
