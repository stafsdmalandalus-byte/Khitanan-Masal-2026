import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  Loader2,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Search,
  Stethoscope,
  Volume2,
  X,
} from 'lucide-react';
import {
  MAX_ACTION_ROOMS_LIMIT,
  MIN_ACTION_ROOMS,
  broadcastRecallCallout,
  clampActionRooms,
  completeAndAutoCallNext,
  fetchActionRoomsCapacity,
  fillActionRooms,
  getLocalActionRoomsCapacity,
  resetParticipantCheckin,
  saveActionRoomsCapacity,
  subscribeActionRoomsRealtime,
  updateTindakanStatus,
} from '../api/dataService';
import type { ActionStatus, Participant, SessionConfigItem } from '../types';
import {
  DEFAULT_SESSION_CONFIG,
  checkMedicalWarnings,
  formatQueueNumber,
  formatUsia,
  isCheckedIn,
  parseQueueNumber,
  resolveParticipantSession,
} from '../utils/helpers';
import { ConfirmModal } from './ConfirmModal';
import { useToast } from './ToastProvider';

const AUTO_CALL_STORAGE_KEY = 'khitan_auto_call_next_v1';

interface MedicalControlTabProps {
  participants: Participant[];
  loading: boolean;
  sessionConfig?: SessionConfigItem[];
  onUpdateLocalParticipant: (id: string, patch: Partial<Participant>) => void;
}

type MedicalFilter = 'semua' | ActionStatus;

interface PendingStatusChange {
  participant: Participant;
  targetStatus: ActionStatus;
  title: string;
  description: string;
  variant: 'primary' | 'amber' | 'danger';
}

export function MedicalControlTab({
  participants,
  loading,
  sessionConfig = DEFAULT_SESSION_CONFIG,
  onUpdateLocalParticipant,
}: MedicalControlTabProps) {
  const { showToast } = useToast();
  const [filter, setFilter] = useState<MedicalFilter>('semua');
  const [onlyMedical, setOnlyMedical] = useState(false);
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [medicalModalParticipant, setMedicalModalParticipant] = useState<Participant | null>(null);
  const [editDoneParticipant, setEditDoneParticipant] = useState<Participant | null>(null);
  const [pendingChange, setPendingChange] = useState<PendingStatusChange | null>(null);
  const [fillingSlots, setFillingSlots] = useState(false);
  const [recallingId, setRecallingId] = useState<string | null>(null);
  const [actionRoomsCapacity, setActionRoomsCapacity] = useState<number>(() =>
    getLocalActionRoomsCapacity()
  );
  const [savingCapacity, setSavingCapacity] = useState(false);
  const [autoCallEnabled, setAutoCallEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_CALL_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    let active = true;
    fetchActionRoomsCapacity()
      .then((cap) => {
        if (active) setActionRoomsCapacity(cap);
      })
      .catch(() => {});

    const unsub = subscribeActionRoomsRealtime((cap) => {
      setActionRoomsCapacity(cap);
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const handleChangeRoomsCapacity = async (nextRaw: number) => {
    const nextCap = clampActionRooms(nextRaw);
    if (nextCap === actionRoomsCapacity || savingCapacity) return;
    const prevCap = actionRoomsCapacity;
    setActionRoomsCapacity(nextCap);
    setSavingCapacity(true);
    try {
      const saved = await saveActionRoomsCapacity(nextCap);
      setActionRoomsCapacity(saved);
      showToast({
        type: 'success',
        title: `Kapasitas diubah ke ${saved} ruang tindakan`,
        message: `Maksimal ${saved} anak ditangani bersamaan & tersinkron ke Live Monitor TV.`,
      });
    } catch (err) {
      setActionRoomsCapacity(prevCap);
      showToast({
        type: 'error',
        title: 'Gagal mengubah kapasitas ruang',
        message: err instanceof Error ? err.message : 'Periksa koneksi internet lalu coba lagi.',
      });
    } finally {
      setSavingCapacity(false);
    }
  };

  const toggleAutoCall = () => {
    setAutoCallEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AUTO_CALL_STORAGE_KEY, String(next));
      } catch {
        // ignore storage restrictions
      }
      showToast({
        type: 'info',
        title: next ? 'Mode Auto-Panggil Aktif' : 'Mode Auto-Panggil Dijeda',
        message: next
          ? 'Saat 1 peserta selesai, antrean menunggu berikutnya otomatis masuk & dipanggil suara di TV.'
          : 'Peserta berikutnya tidak dipanggil otomatis saat selesai. Gunakan tombol manual bila perlu.',
      });
      return next;
    });
  };

  // Only participants who are checked in ('Hadir'), sorted ascending by numeric noUrut
  const presentParticipants = useMemo(() => {
    return participants
      .filter((p) => isCheckedIn(p.statusKehadiran))
      .sort((a, b) => parseQueueNumber(a.noUrut) - parseQueueNumber(b.noUrut));
  }, [participants]);

  const activeParticipants = useMemo(
    () => presentParticipants.filter((p) => p.statusTindakan === 'Sedang Ditangani'),
    [presentParticipants]
  );

  const waitingParticipants = useMemo(
    () => presentParticipants.filter((p) => p.statusTindakan === 'Menunggu'),
    [presentParticipants]
  );

  const counts = useMemo(() => {
    let menunggu = 0;
    let ditangani = 0;
    let selesai = 0;
    let medicalCount = 0;
    for (const p of presentParticipants) {
      if (p.statusTindakan === 'Sedang Ditangani') ditangani++;
      else if (p.statusTindakan === 'Selesai') selesai++;
      else menunggu++;
      if (checkMedicalWarnings(p).hasWarning) medicalCount++;
    }
    return {
      semua: presentParticipants.length,
      Menunggu: menunggu,
      'Sedang Ditangani': ditangani,
      Selesai: selesai,
      medicalCount,
    };
  }, [presentParticipants]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return presentParticipants.filter((p) => {
      if (filter !== 'semua' && p.statusTindakan !== filter) return false;
      if (onlyMedical && !checkMedicalWarnings(p).hasWarning) return false;
      if (!q) return true;
      return (
        p.namaAnak.toLowerCase().includes(q) ||
        p.namaAyah.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        formatQueueNumber(p.noUrut).includes(q)
      );
    });
  }, [presentParticipants, filter, onlyMedical, search]);

  const performStatusUpdate = async (participant: Participant, nextStatus: ActionStatus) => {
    const previousStatus = participant.statusTindakan;

    // Optimistic UI: update card immediately in 0ms so medical desk never waits
    onUpdateLocalParticipant(participant.id, { statusTindakan: nextStatus });
    setPendingChange(null);
    setEditDoneParticipant(null);
    setUpdatingId(participant.id);

    try {
      if (nextStatus === 'Selesai' && previousStatus === 'Sedang Ditangani') {
        const result = await completeAndAutoCallNext(participant.id, {
          autoCall: autoCallEnabled,
          maxSlots: actionRoomsCapacity,
        });

        if (result.promoted) {
          onUpdateLocalParticipant(result.promoted.id, { statusTindakan: 'Sedang Ditangani' });
          const nextQueue = formatQueueNumber(result.promoted.noUrut);
          const hasMed = checkMedicalWarnings(result.promoted).hasWarning;
          showToast({
            type: hasMed ? 'info' : 'success',
            title: `No. ${formatQueueNumber(participant.noUrut)} Selesai → Memanggil No. ${nextQueue}`,
            message: `Ananda ${result.promoted.namaAnak} otomatis masuk ruang tindakan & dipanggil di TV.${
              hasMed ? ' PERHATIAN: Peserta ini memiliki catatan medis khusus!' : ''
            }`,
          });
        } else {
          showToast({
            type: 'success',
            title: `Status diperbarui: Selesai`,
            message: `No. Urut ${formatQueueNumber(participant.noUrut)} — ${participant.namaAnak}`,
          });
        }
      } else {
        await updateTindakanStatus(participant.id, nextStatus);
        showToast({
          type: 'success',
          title: `Status diperbarui: ${nextStatus}`,
          message: `No. Urut ${formatQueueNumber(participant.noUrut)} — ${participant.namaAnak}`,
        });
      }
    } catch (err) {
      // Rollback to previous status if backend write fails
      onUpdateLocalParticipant(participant.id, { statusTindakan: previousStatus });
      showToast({
        type: 'error',
        title: 'Gagal menyimpan perubahan status',
        message: err instanceof Error ? err.message : 'Status dikembalikan. Periksa koneksi lalu coba lagi.',
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleFillRooms = async (count?: number) => {
    if (fillingSlots) return;
    setFillingSlots(true);
    try {
      const promoted = await fillActionRooms(actionRoomsCapacity, count);
      if (promoted.length === 0) {
        showToast({
          type: 'info',
          title: 'Tidak ada peserta dipanggil',
          message:
            waitingParticipants.length === 0
              ? 'Semua peserta yang hadir sudah ditangani atau belum ada antrean menunggu.'
              : `Seluruh ${actionRoomsCapacity} ruang tindakan saat ini sudah terisi penuh.`,
        });
        return;
      }

      for (const item of promoted) {
        onUpdateLocalParticipant(item.id, { statusTindakan: 'Sedang Ditangani' });
      }

      const labels = promoted.map((p) => `#${formatQueueNumber(p.noUrut)} ${p.namaAnak}`).join(', ');
      const medWarnings = promoted.filter((p) => checkMedicalWarnings(p).hasWarning);
      showToast({
        type: 'success',
        title: `Memanggil ${promoted.length} peserta ke ruang tindakan`,
        message: `${labels}${
          medWarnings.length > 0
            ? ` · PERHATIAN: ${medWarnings.length} peserta memiliki catatan medis khusus!`
            : ''
        }`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal memanggil antrean berikutnya',
        message: err instanceof Error ? err.message : 'Periksa koneksi internet lalu coba lagi.',
      });
    } finally {
      setFillingSlots(false);
    }
  };

  const handleRecallParticipant = async (participant: Participant) => {
    if (recallingId === participant.id) return;
    setRecallingId(participant.id);
    try {
      await broadcastRecallCallout({
        noUrut: participant.noUrut,
        namaAnak: participant.namaAnak,
      });
      showToast({
        type: 'success',
        title: `Panggilan Ulang Dikirim ke TV`,
        message: `No. Urut ${formatQueueNumber(participant.noUrut)} — ${participant.namaAnak}`,
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Gagal mengirim panggilan ulang',
        message: 'Periksa koneksi internet perangkat ini.',
      });
    } finally {
      setRecallingId(null);
    }
  };

  const handleResetTestCheckin = async (participant: Participant) => {
    setUpdatingId(participant.id);
    setEditDoneParticipant(null);
    try {
      await resetParticipantCheckin(participant.id);
      onUpdateLocalParticipant(participant.id, {
        statusKehadiran: 'Belum Hadir',
        noUrut: '',
        jamDatang: '',
        statusTindakan: 'Menunggu',
      });
      showToast({
        type: 'success',
        title: 'Status check-in direset',
        message: `${participant.namaAnak} (${participant.id}) dikembalikan ke Belum Hadir.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal mereset status peserta',
        message: err instanceof Error ? err.message : 'Periksa koneksi lalu coba lagi.',
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const freeRoomsCount = Math.max(0, actionRoomsCapacity - activeParticipants.length);
  const slotDisplayCount = Math.max(actionRoomsCapacity, activeParticipants.length);

  return (
    <div className="space-y-4">
      {/* Configurable Treatment Capacity & Auto-Call TV Control Panel */}
      <section className="rounded-2xl border border-[#CBE5DD] bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#004D40] px-2.5 py-1 text-xs font-extrabold text-white">
                <Stethoscope className="h-3.5 w-3.5 text-[#F2C200]" />
                Kapasitas {actionRoomsCapacity} Ruang Tindakan
              </span>

              {/* Quick +/- Room Capacity Stepper (1 - 20) */}
              <div
                className="inline-flex items-center rounded-xl border border-[#CBE5DD] bg-[#F4FAF7] p-0.5"
                title="Atur jumlah anak/ruang yang ditangani bersamaan (1–20)"
              >
                <button
                  type="button"
                  disabled={savingCapacity || actionRoomsCapacity <= MIN_ACTION_ROOMS}
                  onClick={() => handleChangeRoomsCapacity(actionRoomsCapacity - 1)}
                  aria-label="Kurangi kapasitas ruang tindakan"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#004D40] transition-colors hover:bg-white disabled:opacity-35"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[66px] px-2 text-center font-mono text-xs font-extrabold text-[#004D40] tabular-nums">
                  {actionRoomsCapacity} Ruang
                </span>
                <button
                  type="button"
                  disabled={savingCapacity || actionRoomsCapacity >= MAX_ACTION_ROOMS_LIMIT}
                  onClick={() => handleChangeRoomsCapacity(actionRoomsCapacity + 1)}
                  aria-label="Tambah kapasitas ruang tindakan"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#004D40] transition-colors hover:bg-white disabled:opacity-35"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <span
                className={`font-mono text-xs font-bold tabular-nums ${
                  activeParticipants.length >= actionRoomsCapacity
                    ? 'text-amber-700'
                    : 'text-[#004D40]'
                }`}
              >
                {activeParticipants.length} / {actionRoomsCapacity} Terisi
                {waitingParticipants.length > 0
                  ? ` · ${waitingParticipants.length} Menunggu`
                  : ''}
              </span>
            </div>

            {/* Dynamic Visual Room Slots */}
            <div className="flex flex-wrap items-center gap-1.5">
              {Array.from({ length: slotDisplayCount }).map((_, idx) => {
                const occupant = activeParticipants[idx];
                return (
                  <div
                    key={idx}
                    className={`flex min-w-[76px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                      occupant
                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                        : 'border-dashed border-slate-300 bg-slate-50 text-slate-400'
                    }`}
                    title={
                      occupant
                        ? `Ruang ${idx + 1}: No. ${formatQueueNumber(occupant.noUrut)} — ${occupant.namaAnak}`
                        : `Ruang ${idx + 1}: Kosong`
                    }
                  >
                    <span className="text-[10px] font-semibold opacity-70">R{idx + 1}:</span>
                    <span className="font-mono tabular-nums">
                      {occupant ? `#${formatQueueNumber(occupant.noUrut)}` : 'Kosong'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Controls: Auto-Call Toggle + Fill Empty Slots */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleAutoCall}
              aria-pressed={autoCallEnabled}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                autoCallEnabled
                  ? 'border-[#004D40] bg-[#ECF8F5] text-[#004D40]'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <BellRing className={`h-4 w-4 ${autoCallEnabled ? 'text-[#004D40]' : 'text-slate-400'}`} />
              <span>Auto-Panggil TV: {autoCallEnabled ? 'AKTIF' : 'MATI'}</span>
            </button>

            {freeRoomsCount > 0 && waitingParticipants.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={fillingSlots}
                  onClick={() => handleFillRooms(1)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#D97706] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-amber-700 disabled:opacity-60 whitespace-nowrap"
                >
                  {fillingSlots ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  Panggil Berikutnya (+1)
                </button>

                {freeRoomsCount > 1 && waitingParticipants.length > 1 && (
                  <button
                    type="button"
                    disabled={fillingSlots}
                    onClick={() => handleFillRooms()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#004D40] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00382F] disabled:opacity-60 whitespace-nowrap"
                  >
                    <Volume2 className="h-4 w-4 text-[#F2C200]" />
                    Isi {Math.min(freeRoomsCount, waitingParticipants.length)} Ruang Kosong
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {/* Toolbar: Filter Buttons + Quick Search */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
          {(
            [
              { key: 'semua', label: 'Semua Hadir', count: counts.semua },
              { key: 'Menunggu', label: 'Menunggu', count: counts.Menunggu },
              { key: 'Sedang Ditangani', label: 'Sedang Ditangani', count: counts['Sedang Ditangani'] },
              { key: 'Selesai', label: 'Selesai', count: counts.Selesai },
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
                    ? 'bg-white text-[#0F5132] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}{' '}
                <span className="ml-1 font-mono tabular-nums opacity-75">({item.count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() => setOnlyMedical((prev) => !prev)}
            className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              onlyMedical
                ? 'border-red-600 bg-red-600 text-white shadow-xs'
                : 'border-red-200 bg-red-50/70 text-red-700 hover:bg-red-100'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Catatan Medis{' '}
            <span className="font-mono tabular-nums">({counts.medicalCount})</span>
          </button>

          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari no. urut atau nama..."
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F5132] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15"
            />
          </div>
        </div>
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4"
            >
              <div className="flex items-center gap-4">
                <div className="h-14 w-16 animate-pulse rounded-xl bg-slate-100" />
                <div className="space-y-2">
                  <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
                  <div className="h-3 w-52 animate-pulse rounded bg-slate-100" />
                </div>
              </div>
              <div className="h-10 w-32 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <Stethoscope className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-base font-bold text-slate-800">
            {presentParticipants.length === 0
              ? 'Belum ada peserta yang check-in'
              : 'Tidak ada peserta pada filter ini'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {presentParticipants.length === 0
              ? 'Peserta yang telah melakukan registrasi ulang Hari H akan muncul otomatis di sini berdasarkan nomor urut.'
              : 'Coba pilih filter status tindakan lain atau hapus pencarian.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((peserta) => {
            const medical = checkMedicalWarnings(peserta);
            const isUpdating = updatingId === peserta.id;
            const queueStr = formatQueueNumber(peserta.noUrut);
            const participantSession = resolveParticipantSession(peserta, sessionConfig);

            return (
              <article
                key={peserta.id}
                className={`flex flex-col gap-4 rounded-2xl border bg-white p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                  peserta.statusTindakan === 'Sedang Ditangani'
                    ? 'border-amber-300 bg-amber-50/25'
                    : peserta.statusTindakan === 'Selesai'
                      ? 'border-slate-200 bg-slate-50/40'
                      : 'border-slate-200'
                }`}
              >
                {/* Left: Queue Number + Participant Info */}
                <div className="flex items-start gap-3.5 sm:items-center">
                  <div
                    className={`flex h-14 min-w-[68px] shrink-0 flex-col items-center justify-center rounded-xl font-mono tabular-nums ${
                      peserta.statusTindakan === 'Sedang Ditangani'
                        ? 'bg-[#D97706] text-white'
                        : peserta.statusTindakan === 'Selesai'
                          ? 'bg-emerald-100 text-[#064E3B]'
                          : 'bg-[#0F5132] text-white'
                    }`}
                  >
                    <span className="text-[10px] leading-none font-semibold opacity-80">NO</span>
                    <span className="mt-0.5 text-2xl leading-none font-extrabold">{queueStr}</span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">
                        {peserta.namaAnak || '-'}
                      </h3>

                      {/* Clickable Red Medical Warning Badge */}
                      {medical.hasWarning && (
                        <button
                          type="button"
                          onClick={() => setMedicalModalParticipant(peserta)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700 transition-colors hover:bg-red-100"
                        >
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                          Catatan Medis
                        </button>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-[#064E3B] tabular-nums">
                        {peserta.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#004D40]">{participantSession.nama}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatUsia(peserta.usia)}</span>
                      <span aria-hidden="true">·</span>
                      <span>Ayah: {peserta.namaAyah || '-'}</span>
                      {peserta.jamDatang && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">Datang {peserta.jamDatang}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: 1-Click Action Controls */}
                <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3 sm:border-t-0 sm:pt-0">
                  {peserta.statusTindakan === 'Menunggu' && (
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => performStatusUpdate(peserta, 'Sedang Ditangani')}
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#D97706] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-amber-700 disabled:opacity-60 sm:w-auto whitespace-nowrap"
                    >
                      {isUpdating ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                      Mulai Tangani
                    </button>
                  )}

                  {peserta.statusTindakan === 'Sedang Ditangani' && (
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                      <button
                        type="button"
                        disabled={recallingId === peserta.id}
                        onClick={() => handleRecallParticipant(peserta)}
                        title="Bunyikan chime & panggil ulang lewat speaker Live Monitor TV"
                        className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-60 whitespace-nowrap"
                      >
                        {recallingId === peserta.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                        Panggil Suara
                      </button>
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() =>
                          setPendingChange({
                            participant: peserta,
                            targetStatus: 'Menunggu',
                            title: 'Kembalikan ke Status Menunggu?',
                            description: `Apakah Anda yakin membatalkan status "Sedang Ditangani" untuk No. Urut ${queueStr} (${peserta.namaAnak}) dan mengembalikannya ke antrean Menunggu?`,
                            variant: 'amber',
                          })
                        }
                        className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => performStatusUpdate(peserta, 'Selesai')}
                        className="flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#004D40] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#00382F] disabled:opacity-60 sm:flex-initial whitespace-nowrap"
                      >
                        {isUpdating ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        {autoCallEnabled && waitingParticipants.length > 0
                          ? 'Selesai & Panggil'
                          : 'Selesai'}
                      </button>
                    </div>
                  )}

                  {peserta.statusTindakan === 'Selesai' && (
                    <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2 text-sm font-bold text-[#0F5132]">
                        <CheckCircle2 className="h-4 w-4" />
                        Selesai ✓
                      </span>
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => setEditDoneParticipant(peserta)}
                        className="min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 underline underline-offset-2 transition-colors hover:bg-slate-100 hover:text-slate-800"
                      >
                        Ubah
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Medical Notes Detail Modal */}
      {medicalModalParticipant && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="medical-detail-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-red-200 bg-white shadow-xl">
            <div className="flex items-center justify-between bg-red-600 px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <h3 id="medical-detail-title" className="text-sm font-extrabold uppercase tracking-wide">
                  Detail Catatan Medis Khusus
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMedicalModalParticipant(null)}
                aria-label="Tutup modal medis"
                className="rounded-lg p-1 text-red-100 hover:bg-red-700 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5">
              <div className="border-b border-slate-100 pb-3.5">
                <p className="text-lg font-extrabold text-slate-900">
                  {medicalModalParticipant.namaAnak}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  No. Urut{' '}
                  <span className="font-mono font-bold text-[#064E3B] tabular-nums">
                    {formatQueueNumber(medicalModalParticipant.noUrut)}
                  </span>
                  <span> · {medicalModalParticipant.id}</span>
                  <span> · {formatUsia(medicalModalParticipant.usia)}</span>
                </p>
              </div>

              <div className="mt-4 space-y-2.5">
                {checkMedicalWarnings(medicalModalParticipant).items.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5"
                  >
                    <p className="text-[11px] font-bold tracking-wide text-red-700 uppercase">
                      {item.label}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-red-950">{item.value}</p>
                  </div>
                ))}
              </div>

              {(medicalModalParticipant.beratBadan || medicalModalParticipant.tinggiBadan) && (
                <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
                  <div>
                    <span className="text-slate-500">Berat Badan: </span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {medicalModalParticipant.beratBadan || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Tinggi Badan: </span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {medicalModalParticipant.tinggiBadan || '-'}
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setMedicalModalParticipant(null)}
                className="mt-5 min-h-[44px] w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-slate-800"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit "Selesai" Status Modal */}
      {editDoneParticipant && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-done-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="edit-done-title" className="text-base font-bold text-slate-900">
                  Ubah Status Tindakan
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Pilih status baru untuk No. Urut{' '}
                  <span className="font-mono font-bold text-[#064E3B] tabular-nums">
                    {formatQueueNumber(editDoneParticipant.noUrut)}
                  </span>{' '}
                  — <strong>{editDoneParticipant.namaAnak}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditDoneParticipant(null)}
                aria-label="Tutup dialog"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                disabled={updatingId === editDoneParticipant.id}
                onClick={() => performStatusUpdate(editDoneParticipant, 'Sedang Ditangani')}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#D97706] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-amber-700 disabled:opacity-60"
              >
                <Stethoscope className="h-4 w-4" />
                Kembalikan ke "Sedang Ditangani"
              </button>
              <button
                type="button"
                disabled={updatingId === editDoneParticipant.id}
                onClick={() => performStatusUpdate(editDoneParticipant, 'Menunggu')}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
              >
                <Clock className="h-4 w-4" />
                Kembalikan ke "Menunggu"
              </button>
              <button
                type="button"
                disabled={updatingId === editDoneParticipant.id}
                onClick={() => handleResetTestCheckin(editDoneParticipant)}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset ke "Belum Hadir" (Hapus Uji Coba)
              </button>
              <button
                type="button"
                onClick={() => setEditDoneParticipant(null)}
                className="min-h-[40px] w-full rounded-xl px-4 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Reverting Sedang Ditangani -> Menunggu */}
      <ConfirmModal
        open={Boolean(pendingChange)}
        title={pendingChange?.title ?? ''}
        description={pendingChange?.description ?? ''}
        confirmLabel="Ya, Kembalikan"
        variant={pendingChange?.variant ?? 'amber'}
        loading={Boolean(updatingId)}
        onCancel={() => setPendingChange(null)}
        onConfirm={() => {
          if (pendingChange) {
            performStatusUpdate(pendingChange.participant, pendingChange.targetStatus);
          }
        }}
      />
    </div>
  );
}
