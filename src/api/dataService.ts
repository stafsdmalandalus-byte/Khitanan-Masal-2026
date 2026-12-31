import type {
  ActionStatus,
  CardData,
  CheckinResult,
  GiftPickupMap,
  GiftPickupRecord,
  MonitorStats,
  Participant,
  SessionConfigItem,
} from '../types';
import {
  setCachedCard,
  setCachedMonitorStats,
  setCachedParticipants,
} from '../utils/cache';
import {
  DEFAULT_PHOTOBOOTH_DRIVE_URL,
  DEFAULT_SESSION_CONFIG,
  formatSessionLabel,
  isCheckedIn,
  isWaSent,
  normalizeActionStatus,
  parseQueueNumber,
  resolveParticipantSession,
} from '../utils/helpers';
import * as gasApi from './gasApi';
import type { DriveScanSummary } from './googleDriveService';
import { isSupabaseEnabled, supabase } from './supabaseClient';

export { isSupabaseEnabled };

const SESSION_CONFIG_STORAGE_KEY = 'khitan_session_config_v2';
const WA_H5_LOCAL_SENT_KEY = 'khitan_wa_h5_sent_v2';
const WA_H5_MIGRATION_KEY = 'khitan_wa_h5_reset_2sesi_v1';
const WA_H5_MIGRATION_ROW_ID = 'wa_h5_reset_2026_2sesi';
const ACTION_ROOMS_STORAGE_KEY = 'khitan_action_rooms_v1';
const ACTION_ROOMS_CHANNEL = 'khitan-action-rooms-sync';
const GIFT_PICKUPS_STORAGE_KEY = 'khitan_gift_pickups_v1';
const GIFT_PICKUPS_CHANNEL = 'khitan-gift-pickups-sync';
const GIFT_ROW_PREFIX = 'bingkisan_';
const WA_FOTO_URL_STORAGE_KEY = 'khitan_wa_foto_url_v1';
const WA_FOTO_SENT_STORAGE_KEY = 'khitan_wa_foto_sent_v1';
const WA_FOTO_SCAN_STORAGE_KEY = 'khitan_wa_foto_scan_v1';
const WA_FOTO_URL_ROW_ID = 'wa_foto_config';
const WA_FOTO_SCAN_ROW_ID = 'wa_foto_scan';
const WA_FOTO_SENT_ROW_PREFIX = 'wafoto_';
const WA_FOTO_CHANNEL = 'khitan-wa-foto-sync';
const OLD_PHOTOBOOTH_FOLDER_ID = '1wpMI5ulPrA8cCLnWySUdmDvcJxLrvT8T';

function normalizePhotoboothDriveUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed || trimmed.includes(OLD_PHOTOBOOTH_FOLDER_ID)) {
    return DEFAULT_PHOTOBOOTH_DRIVE_URL;
  }
  return trimmed;
}

export const DEFAULT_ACTION_ROOMS = 5;
export const MIN_ACTION_ROOMS = 1;
export const MAX_ACTION_ROOMS_LIMIT = 20;

function isMissingSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = (err.code || '').toUpperCase();
  const msg = (err.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === '42P01' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find')
  );
}

function getLocalWaH5Set(): Set<string> {
  try {
    const raw = localStorage.getItem(WA_H5_LOCAL_SENT_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveLocalWaH5Sent(id: string): void {
  try {
    const set = getLocalWaH5Set();
    set.add(id);
    localStorage.setItem(WA_H5_LOCAL_SENT_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage limits
  }
}

export function getLocalSessionConfig(): SessionConfigItem[] {
  try {
    const raw = localStorage.getItem(SESSION_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_SESSION_CONFIG;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 2) {
      return parsed as SessionConfigItem[];
    }
    return DEFAULT_SESSION_CONFIG;
  } catch {
    return DEFAULT_SESSION_CONFIG;
  }
}

function saveLocalSessionConfig(config: SessionConfigItem[]): void {
  try {
    localStorage.setItem(SESSION_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

interface SupabasePesertaRow {
  id: string;
  nama_anak: string | null;
  usia: string | null;
  nama_ayah: string | null;
  alamat: string | null;
  wa: string | null;
  sumber: string | null;
  status_wa: string | null;
  status_wa_h5?: string | null;
  sesi?: string | null;
  status_kehadiran: string | null;
  no_urut: number | null;
  jam_datang: string | null;
  status_tindakan: string | null;
  berat_badan: string | null;
  tinggi_badan: string | null;
  alergi: string | null;
  penyakit: string | null;
  pendarahan: string | null;
}

function rowToParticipant(row: SupabasePesertaRow, localH5Set?: Set<string>): Participant {
  const hasDbH5Column = row.status_wa_h5 !== undefined && row.status_wa_h5 !== null;
  const mergedH5 = hasDbH5Column
    ? row.status_wa_h5 || 'Belum Dikirim'
    : (localH5Set ?? getLocalWaH5Set()).has(row.id)
      ? 'Terkirim'
      : 'Belum Dikirim';

  return {
    id: row.id,
    namaAnak: row.nama_anak ?? '',
    usia: row.usia ?? '',
    namaAyah: row.nama_ayah ?? '',
    alamat: row.alamat ?? '',
    wa: row.wa ?? '',
    sumber: row.sumber || 'Online',
    statusWa: row.status_wa || 'Belum Dikirim',
    statusWaH5: mergedH5,
    sesi: row.sesi ?? '',
    statusKehadiran: row.status_kehadiran || 'Belum Hadir',
    noUrut: row.no_urut != null ? String(row.no_urut) : '',
    jamDatang: row.jam_datang ?? '',
    statusTindakan: normalizeActionStatus(row.status_tindakan),
    beratBadan: row.berat_badan ?? '',
    tinggiBadan: row.tinggi_badan ?? '',
    alergi: row.alergi ?? '',
    penyakit: row.penyakit ?? '',
    pendarahan: row.pendarahan ?? '',
  };
}

function computeMonitorStatsFromRows(rows: SupabasePesertaRow[]): MonitorStats {
  const total = rows.length;
  const presentRows = rows
    .filter((r) => isCheckedIn(r.status_kehadiran))
    .sort((a, b) => (a.no_urut ?? Number.MAX_SAFE_INTEGER) - (b.no_urut ?? Number.MAX_SAFE_INTEGER));

  const hadir = presentRows.length;
  let maxUrut = 0;
  let selesai = 0;
  const sedangDitangani: { noUrut: string; namaAnak: string }[] = [];
  const antreanBerikutnya: { noUrut: string; namaAnak: string }[] = [];

  for (const r of presentRows) {
    if (r.no_urut != null && r.no_urut > maxUrut) {
      maxUrut = r.no_urut;
    }
    const status = normalizeActionStatus(r.status_tindakan);
    const urutStr = r.no_urut != null ? String(r.no_urut) : '';
    const nama = r.nama_anak ?? '';

    if (status === 'Selesai') {
      selesai++;
    } else if (status === 'Sedang Ditangani') {
      sedangDitangani.push({ noUrut: urutStr, namaAnak: nama });
    } else if (antreanBerikutnya.length < 5) {
      antreanBerikutnya.push({ noUrut: urutStr, namaAnak: nama });
    }
  }

  return {
    total,
    hadir,
    noUrutTerakhir: maxUrut > 0 ? String(maxUrut) : '-',
    selesai,
    sedangDitangani,
    antreanBerikutnya,
  };
}

/** Fire-and-forget mirror write to Google Apps Script so Google Sheets stays backed up without blocking Hari H operations. */
function mirrorToSheetsInBackground(task: () => Promise<unknown>): void {
  task().catch(() => {
    // Silent background mirror failure — primary state is already safely persisted in Supabase
  });
}

// In-flight deduplication prevents overlapping slow GAS polls from piling up
let inFlightListPromise: Promise<Participant[]> | null = null;
let inFlightMonitorPromise: Promise<MonitorStats> | null = null;

export async function fetchParticipants(): Promise<Participant[]> {
  if (inFlightListPromise) return inFlightListPromise;

  const runner = (async () => {
    if (isSupabaseEnabled && supabase) {
      const { data, error } = await supabase
        .from('peserta')
        .select('*')
        .order('id', { ascending: true });

      if (error) {
        if (
          error.message.includes('peserta') &&
          (error.message.includes('not find') || error.message.includes('does not exist'))
        ) {
          throw new Error(
            'Tabel "peserta" belum dibuat di Supabase. Jalankan isi file supabase_schema.sql di menu SQL Editor Supabase terlebih dahulu.'
          );
        }
        throw new Error(`Database error: ${error.message}`);
      }

      const localH5Set = getLocalWaH5Set();
      const list = ((data ?? []) as SupabasePesertaRow[]).map((row) =>
        rowToParticipant(row, localH5Set)
      );
      if (list.length > 0) {
        setCachedParticipants(list);
      }
      return list;
    }

    const list = await gasApi.fetchParticipants();
    if (list.length > 0) {
      setCachedParticipants(list);
    }
    return list;
  })();

  inFlightListPromise = runner;
  try {
    return await runner;
  } finally {
    inFlightListPromise = null;
  }
}

export async function fetchParticipantCard(id: string): Promise<CardData> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase
      .from('peserta')
      .select('id, nama_anak, usia, nama_ayah, alamat, status_kehadiran, no_urut')
      .eq('id', id)
      .maybeSingle();

    if (!error && data) {
      const row = data as SupabasePesertaRow;
      const card: CardData = {
        id: row.id,
        namaAnak: row.nama_anak ?? '',
        usia: row.usia ?? '',
        namaAyah: row.nama_ayah ?? '',
        alamat: row.alamat ?? '',
        statusKehadiran: row.status_kehadiran || 'Belum Hadir',
        noUrut: row.no_urut != null ? String(row.no_urut) : '',
      };
      setCachedCard(card);
      return card;
    }
    // If not yet synced into Supabase, fall back cleanly to Google Apps Script
  }

  const card = await gasApi.fetchParticipantCard(id);
  setCachedCard(card);
  return card;
}

export async function fetchMonitorStats(): Promise<MonitorStats> {
  if (inFlightMonitorPromise) return inFlightMonitorPromise;

  const runner = (async () => {
    if (isSupabaseEnabled && supabase) {
      const { data, error } = await supabase
        .from('peserta')
        .select('id, nama_anak, status_kehadiran, no_urut, status_tindakan');

      if (error) {
        throw new Error(`Database error: ${error.message}`);
      }

      const stats = computeMonitorStatsFromRows((data ?? []) as SupabasePesertaRow[]);
      setCachedMonitorStats(stats);
      return stats;
    }

    const stats = await gasApi.fetchMonitorStats();
    setCachedMonitorStats(stats);
    return stats;
  })();

  inFlightMonitorPromise = runner;
  try {
    return await runner;
  } finally {
    inFlightMonitorPromise = null;
  }
}

export async function markWaSent(id: string): Promise<{ ok: boolean }> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase
      .from('peserta')
      .update({ status_wa: 'Terkirim', updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      throw new Error(`Gagal menyimpan status WA: ${error.message}`);
    }

    mirrorToSheetsInBackground(() => gasApi.markWaSent(id));
    return { ok: true };
  }

  return gasApi.markWaSent(id);
}

export async function checkinParticipant(id: string): Promise<CheckinResult> {
  if (isSupabaseEnabled && supabase) {
    const { data, error } = await supabase.rpc('checkin_peserta', { p_id: id });
    if (error) {
      throw new Error(`Gagal check-in: ${error.message}`);
    }

    const result = (data ?? {}) as CheckinResult;
    if (!result.ok) {
      throw new Error(result.error || 'Gagal melakukan check-in peserta.');
    }

    // Mirror check-in to Google Sheets in background without blocking the registration desk
    mirrorToSheetsInBackground(() => gasApi.checkinParticipant(id));
    return result;
  }

  return gasApi.checkinParticipant(id);
}

export async function updateTindakanStatus(
  id: string,
  statusTindakan: ActionStatus
): Promise<{ ok: boolean }> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase
      .from('peserta')
      .update({ status_tindakan: statusTindakan, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      throw new Error(`Gagal memperbarui tindakan: ${error.message}`);
    }

    mirrorToSheetsInBackground(() => gasApi.updateTindakanStatus(id, statusTindakan));
    return { ok: true };
  }

  return gasApi.updateTindakanStatus(id, statusTindakan);
}

export const MAX_ACTION_ROOMS = 5;

export interface CompleteAndPromoteResult {
  ok: boolean;
  promoted: Participant | null;
}

/**
 * Mark a participant as 'Selesai' and, when autoCall is enabled and active rooms < maxSlots,
 * promote the next checked-in waiting participant (lowest no_urut) to 'Sedang Ditangani'.
 * Uses conditional update (.eq('status_tindakan', 'Menunggu')) so concurrent officers cannot double-call.
 */
export async function completeAndAutoCallNext(
  finishedId: string,
  options: { autoCall: boolean; maxSlots?: number } = { autoCall: true, maxSlots: MAX_ACTION_ROOMS }
): Promise<CompleteAndPromoteResult> {
  const maxSlots = options.maxSlots ?? MAX_ACTION_ROOMS;
  await updateTindakanStatus(finishedId, 'Selesai');

  if (!options.autoCall) {
    return { ok: true, promoted: null };
  }

  if (isSupabaseEnabled && supabase) {
    const { data: rows, error } = await supabase
      .from('peserta')
      .select('*')
      .neq('id', finishedId);

    if (error || !rows) {
      return { ok: true, promoted: null };
    }

    const presentRows = (rows as SupabasePesertaRow[]).filter((r) =>
      isCheckedIn(r.status_kehadiran)
    );
    const activeCount = presentRows.filter(
      (r) => normalizeActionStatus(r.status_tindakan) === 'Sedang Ditangani'
    ).length;

    if (activeCount >= maxSlots) {
      return { ok: true, promoted: null };
    }

    const waitingQueue = presentRows
      .filter((r) => normalizeActionStatus(r.status_tindakan) === 'Menunggu')
      .sort(
        (a, b) =>
          (a.no_urut ?? Number.MAX_SAFE_INTEGER) - (b.no_urut ?? Number.MAX_SAFE_INTEGER)
      );

    // Conditional update loop protects against 2 phones finishing in the same millisecond
    for (const candidate of waitingQueue) {
      const { data: updatedRows, error: promoteErr } = await supabase
        .from('peserta')
        .update({ status_tindakan: 'Sedang Ditangani', updated_at: new Date().toISOString() })
        .eq('id', candidate.id)
        .eq('status_tindakan', 'Menunggu')
        .select('*');

      if (!promoteErr && updatedRows && updatedRows.length > 0) {
        mirrorToSheetsInBackground(() =>
          gasApi.updateTindakanStatus(candidate.id, 'Sedang Ditangani')
        );
        return {
          ok: true,
          promoted: rowToParticipant(updatedRows[0] as SupabasePesertaRow),
        };
      }
    }

    return { ok: true, promoted: null };
  }

  // Fallback for GAS-only mode
  const all = await gasApi.fetchParticipants();
  const present = all.filter((p) => p.id !== finishedId && isCheckedIn(p.statusKehadiran));
  const activeCount = present.filter((p) => p.statusTindakan === 'Sedang Ditangani').length;
  if (activeCount >= maxSlots) {
    return { ok: true, promoted: null };
  }

  const nextWaiting = present
    .filter((p) => p.statusTindakan === 'Menunggu')
    .sort((a, b) => parseQueueNumber(a.noUrut) - parseQueueNumber(b.noUrut))[0];

  if (!nextWaiting) {
    return { ok: true, promoted: null };
  }

  await gasApi.updateTindakanStatus(nextWaiting.id, 'Sedang Ditangani');
  return {
    ok: true,
    promoted: { ...nextWaiting, statusTindakan: 'Sedang Ditangani' },
  };
}

/**
 * Fill empty treatment room slots (up to maxSlots, or limited by count) with waiting participants
 * in ascending queue order.
 */
export async function fillActionRooms(
  maxSlots = MAX_ACTION_ROOMS,
  count?: number
): Promise<Participant[]> {
  const promotedList: Participant[] = [];

  if (isSupabaseEnabled && supabase) {
    const { data: rows, error } = await supabase.from('peserta').select('*');
    if (error || !rows) {
      throw new Error(error?.message || 'Gagal membaca antrean ruang tindakan.');
    }

    const presentRows = (rows as SupabasePesertaRow[]).filter((r) =>
      isCheckedIn(r.status_kehadiran)
    );
    const activeCount = presentRows.filter(
      (r) => normalizeActionStatus(r.status_tindakan) === 'Sedang Ditangani'
    ).length;

    const freeSlots = Math.max(0, maxSlots - activeCount);
    const targetCount = count !== undefined ? Math.min(freeSlots, count) : freeSlots;
    if (targetCount <= 0) return [];

    const waitingQueue = presentRows
      .filter((r) => normalizeActionStatus(r.status_tindakan) === 'Menunggu')
      .sort(
        (a, b) =>
          (a.no_urut ?? Number.MAX_SAFE_INTEGER) - (b.no_urut ?? Number.MAX_SAFE_INTEGER)
      );

    for (const candidate of waitingQueue) {
      if (promotedList.length >= targetCount) break;

      const { data: updatedRows, error: promoteErr } = await supabase
        .from('peserta')
        .update({ status_tindakan: 'Sedang Ditangani', updated_at: new Date().toISOString() })
        .eq('id', candidate.id)
        .eq('status_tindakan', 'Menunggu')
        .select('*');

      if (!promoteErr && updatedRows && updatedRows.length > 0) {
        mirrorToSheetsInBackground(() =>
          gasApi.updateTindakanStatus(candidate.id, 'Sedang Ditangani')
        );
        promotedList.push(rowToParticipant(updatedRows[0] as SupabasePesertaRow));
      }
    }

    return promotedList;
  }

  const all = await gasApi.fetchParticipants();
  const present = all.filter((p) => isCheckedIn(p.statusKehadiran));
  const activeCount = present.filter((p) => p.statusTindakan === 'Sedang Ditangani').length;
  const freeSlots = Math.max(0, maxSlots - activeCount);
  const targetCount = count !== undefined ? Math.min(freeSlots, count) : freeSlots;
  if (targetCount <= 0) return [];

  const waiting = present
    .filter((p) => p.statusTindakan === 'Menunggu')
    .sort((a, b) => parseQueueNumber(a.noUrut) - parseQueueNumber(b.noUrut))
    .slice(0, targetCount);

  for (const item of waiting) {
    await gasApi.updateTindakanStatus(item.id, 'Sedang Ditangani');
    promotedList.push({ ...item, statusTindakan: 'Sedang Ditangani' });
  }
  return promotedList;
}

/**
 * Pulls all registrants from Google Sheets (GAS ?action=list) and upserts them into Supabase.
 * Preserves live Hari H progress (statusKehadiran = Hadir, noUrut, statusTindakan) and session/H-5 fields
 * already recorded in Supabase while importing any newly added/pasted registrants from Google Sheets.
 */
export async function syncSheetsToSupabase(): Promise<{
  totalSynced: number;
  newlyAdded: number;
  removedCount: number;
  deletePermissionNeeded: boolean;
  orphanIds: string[];
}> {
  if (!isSupabaseEnabled || !supabase) {
    throw new Error('Mode Hybrid Supabase belum aktif.');
  }

  const [sheetList, existingRes] = await Promise.all([
    gasApi.fetchParticipants(),
    supabase.from('peserta').select('*'),
  ]);

  if (existingRes.error) {
    if (existingRes.error.message.toLowerCase().includes('permission denied')) {
      throw new Error(
        'Izin akses tabel "peserta" di Supabase belum dibuka. Jalankan perintah GRANT di SQL Editor Supabase terlebih dahulu.'
      );
    }
    throw new Error(`Gagal membaca data Supabase: ${existingRes.error.message}`);
  }

  const existingRows = (existingRes.data ?? []) as Partial<SupabasePesertaRow>[];
  const hasSessionColumns =
    existingRows.length === 0
      ? false
      : 'sesi' in existingRows[0] && 'status_wa_h5' in existingRows[0];

  const existingMap = new Map<string, Partial<SupabasePesertaRow>>();
  for (const row of existingRows) {
    if (row.id) existingMap.set(row.id, row);
  }

  const activeSessionConfig = getLocalSessionConfig();

  // Deduplicate by ID (keep last occurrence) so accidental duplicate rows in Sheets never break upsert
  const uniqueSheetMap = new Map<string, Participant>();
  for (const p of sheetList) {
    const cleanId = p.id.trim();
    if (cleanId) {
      uniqueSheetMap.set(cleanId, { ...p, id: cleanId });
    }
  }

  let newlyAdded = 0;
  const nowIso = new Date().toISOString();

  const buildRowPayload = (p: Participant, includeSessionFields: boolean) => {
    const existing = existingMap.get(p.id);
    const existingPresent = isCheckedIn(existing?.status_kehadiran);
    const sheetPresent = isCheckedIn(p.statusKehadiran);
    const sheetUrutNum = parseQueueNumber(p.noUrut);
    const safeSheetUrut = sheetUrutNum !== Number.MAX_SAFE_INTEGER ? sheetUrutNum : null;

    const base: Record<string, unknown> = {
      id: p.id,
      nama_anak: p.namaAnak,
      usia: p.usia,
      nama_ayah: p.namaAyah,
      alamat: p.alamat,
      wa: p.wa,
      sumber: p.sumber || 'Online',
      status_wa:
        isWaSent(existing?.status_wa) || isWaSent(p.statusWa) ? 'Terkirim' : 'Belum Dikirim',
      status_kehadiran: existingPresent || sheetPresent ? 'Hadir' : 'Belum Hadir',
      no_urut: existingPresent && existing?.no_urut != null ? existing.no_urut : safeSheetUrut,
      jam_datang: existingPresent && existing?.jam_datang ? existing.jam_datang : p.jamDatang,
      status_tindakan: existingPresent
        ? normalizeActionStatus(existing?.status_tindakan)
        : p.statusTindakan,
      berat_badan: p.beratBadan,
      tinggi_badan: p.tinggiBadan,
      alergi: p.alergi,
      penyakit: p.penyakit,
      pendarahan: p.pendarahan,
      updated_at: nowIso,
    };

    if (includeSessionFields) {
      const resolvedSession = resolveParticipantSession(p, activeSessionConfig);
      base.sesi = existing?.sesi || p.sesi || formatSessionLabel(resolvedSession);
      base.status_wa_h5 =
        isWaSent(existing?.status_wa_h5) || isWaSent(p.statusWaH5)
          ? 'Terkirim'
          : 'Belum Dikirim';
    }

    return base;
  };

  const uniqueList = Array.from(uniqueSheetMap.values());
  for (const p of uniqueList) {
    if (!existingMap.has(p.id)) newlyAdded++;
  }

  let includeSessionFields = hasSessionColumns;
  const chunkSize = 200;
  for (let i = 0; i < uniqueList.length; i += chunkSize) {
    const slice = uniqueList.slice(i, i + chunkSize);
    const chunk = slice.map((p) => buildRowPayload(p, includeSessionFields));
    const { error } = await supabase.from('peserta').upsert(chunk, { onConflict: 'id' });
    if (error) {
      if (includeSessionFields && isMissingSchemaError(error)) {
        includeSessionFields = false;
        const fallbackChunk = slice.map((p) => buildRowPayload(p, false));
        const { error: retryErr } = await supabase
          .from('peserta')
          .upsert(fallbackChunk, { onConflict: 'id' });
        if (retryErr) {
          throw new Error(`Gagal menyinkronkan ke Supabase: ${retryErr.message}`);
        }
        continue;
      }
      if (error.message.toLowerCase().includes('permission denied')) {
        throw new Error(
          'Izin tulis tabel "peserta" di Supabase belum dibuka. Jalankan perintah GRANT di SQL Editor Supabase terlebih dahulu.'
        );
      }
      throw new Error(`Gagal menyinkronkan ke Supabase: ${error.message}`);
    }
  }

  // Prune rows in Supabase that were deleted from Google Sheets (e.g., duplicate entries removed in Spreadsheet)
  let removedCount = 0;
  let deletePermissionNeeded = false;
  const orphanIds =
    uniqueList.length > 0
      ? Array.from(existingMap.keys()).filter((id) => !uniqueSheetMap.has(id))
      : [];

  if (orphanIds.length > 0) {
    const deleteChunkSize = 100;
    for (let i = 0; i < orphanIds.length; i += deleteChunkSize) {
      const idSlice = orphanIds.slice(i, i + deleteChunkSize);
      const { error: delErr } = await supabase.from('peserta').delete().in('id', idSlice);
      if (delErr) {
        if (
          delErr.code === '42501' ||
          delErr.message.toLowerCase().includes('permission denied') ||
          delErr.message.toLowerCase().includes('row-level security')
        ) {
          deletePermissionNeeded = true;
          break;
        }
        throw new Error(`Gagal menghapus data lama dari Supabase: ${delErr.message}`);
      }
      removedCount += idSlice.length;
    }
  }

  return {
    totalSynced: uniqueList.length,
    newlyAdded,
    removedCount,
    deletePermissionNeeded,
    orphanIds,
  };
}

/**
 * Loads the 2-session schedule config from Supabase (if table exists) with localStorage fallback.
 */
export async function fetchSessionConfig(): Promise<{
  config: SessionConfigItem[];
  dbSchemaReady: boolean;
}> {
  const localConfig = getLocalSessionConfig();
  if (!isSupabaseEnabled || !supabase) {
    return { config: localConfig, dbSchemaReady: false };
  }

  const { data, error } = await supabase
    .from('pengaturan_sesi')
    .select('config')
    .eq('id', 'default')
    .maybeSingle();

  if (error) {
    if (isMissingSchemaError(error)) {
      return { config: localConfig, dbSchemaReady: false };
    }
    return { config: localConfig, dbSchemaReady: true };
  }

  const dbConfig = data?.config;
  if (Array.isArray(dbConfig) && dbConfig.length === 2) {
    const typed = dbConfig as SessionConfigItem[];
    saveLocalSessionConfig(typed);
    return { config: typed, dbSchemaReady: true };
  }

  return { config: localConfig, dbSchemaReady: true };
}

export function clampActionRooms(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ACTION_ROOMS;
  return Math.min(MAX_ACTION_ROOMS_LIMIT, Math.max(MIN_ACTION_ROOMS, Math.round(value)));
}

export function getLocalActionRoomsCapacity(): number {
  try {
    const raw = localStorage.getItem(ACTION_ROOMS_STORAGE_KEY);
    if (!raw) return DEFAULT_ACTION_ROOMS;
    return clampActionRooms(parseInt(raw, 10));
  } catch {
    return DEFAULT_ACTION_ROOMS;
  }
}

function saveLocalActionRoomsCapacity(capacity: number): number {
  const safe = clampActionRooms(capacity);
  try {
    localStorage.setItem(ACTION_ROOMS_STORAGE_KEY, String(safe));
  } catch {
    // ignore storage errors
  }
  return safe;
}

/**
 * Loads concurrent treatment room capacity from Supabase (`pengaturan_sesi` id='action_rooms')
 * with localStorage fallback.
 */
export async function fetchActionRoomsCapacity(): Promise<number> {
  const localVal = getLocalActionRoomsCapacity();
  if (!isSupabaseEnabled || !supabase) {
    return localVal;
  }

  const { data, error } = await supabase
    .from('pengaturan_sesi')
    .select('config')
    .eq('id', 'action_rooms')
    .maybeSingle();

  if (error || !data?.config) {
    return localVal;
  }

  const rawCap = (data.config as { capacity?: unknown }).capacity;
  const parsed = typeof rawCap === 'number' ? rawCap : Number(rawCap);
  if (Number.isFinite(parsed) && parsed >= MIN_ACTION_ROOMS) {
    return saveLocalActionRoomsCapacity(parsed);
  }

  return localVal;
}

/**
 * Saves concurrent treatment room capacity to Supabase & broadcasts to all open TV / panitia screens.
 */
export async function saveActionRoomsCapacity(capacity: number): Promise<number> {
  const safe = saveLocalActionRoomsCapacity(capacity);

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(ACTION_ROOMS_CHANNEL);
      bc.postMessage({ capacity: safe });
      bc.close();
    } catch {
      // ignore BroadcastChannel failures
    }
  }

  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase
      .from('pengaturan_sesi')
      .upsert(
        { id: 'action_rooms', config: { capacity: safe }, updated_at: new Date().toISOString() },
        { onConflict: 'id' }
      );

    if (error && !isMissingSchemaError(error)) {
      throw new Error(`Gagal menyimpan kapasitas ruang: ${error.message}`);
    }
  }

  return safe;
}

/**
 * Subscribes to live treatment room capacity updates across devices & tabs.
 */
export function subscribeActionRoomsRealtime(onChange: (capacity: number) => void): () => void {
  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      bc = new BroadcastChannel(ACTION_ROOMS_CHANNEL);
      bc.onmessage = (event) => {
        const cap = (event.data as { capacity?: unknown })?.capacity;
        if (typeof cap === 'number' && Number.isFinite(cap)) {
          onChange(saveLocalActionRoomsCapacity(cap));
        }
      };
    } catch {
      bc = null;
    }
  }

  if (!isSupabaseEnabled || !supabase) {
    return () => {
      bc?.close();
    };
  }

  const client = supabase;
  const channel = client
    .channel(`action-rooms-live-${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'pengaturan_sesi', filter: 'id=eq.action_rooms' },
      (payload) => {
        const nextRow = payload.new as { config?: { capacity?: unknown } } | undefined;
        const rawCap = nextRow?.config?.capacity;
        const parsed = typeof rawCap === 'number' ? rawCap : Number(rawCap);
        if (Number.isFinite(parsed) && parsed >= MIN_ACTION_ROOMS) {
          onChange(saveLocalActionRoomsCapacity(parsed));
        }
      }
    )
    .subscribe();

  return () => {
    bc?.close();
    client.removeChannel(channel).catch(() => {});
  };
}

/**
 * Saves 2-session config and updates every participant's `sesi` label in Supabase (with graceful fallback).
 */
export async function saveSessionConfigAndSyncPeserta(
  config: SessionConfigItem[],
  participants: Participant[]
): Promise<{ savedToDb: boolean; sqlNeeded: boolean }> {
  saveLocalSessionConfig(config);

  if (!isSupabaseEnabled || !supabase) {
    return { savedToDb: false, sqlNeeded: false };
  }

  const nowIso = new Date().toISOString();
  const { error: cfgError } = await supabase
    .from('pengaturan_sesi')
    .upsert({ id: 'default', config, updated_at: nowIso }, { onConflict: 'id' });

  if (cfgError) {
    if (isMissingSchemaError(cfgError)) {
      return { savedToDb: false, sqlNeeded: true };
    }
    throw new Error(`Gagal menyimpan pengaturan sesi: ${cfgError.message}`);
  }

  // Update `sesi` field per session group in Supabase (at most 2 clean UPDATE queries)
  for (const session of config) {
    const ids = participants
      .filter((p) => resolveParticipantSession(p, config).id === session.id)
      .map((p) => p.id);

    if (ids.length === 0) continue;

    const { error: rowErr } = await supabase
      .from('peserta')
      .update({
        sesi: formatSessionLabel(session),
        updated_at: nowIso,
      })
      .in('id', ids);

    if (rowErr) {
      if (isMissingSchemaError(rowErr)) {
        return { savedToDb: false, sqlNeeded: true };
      }
      throw new Error(`Gagal memperbarui kolom sesi peserta: ${rowErr.message}`);
    }
  }

  return { savedToDb: true, sqlNeeded: false };
}

/**
 * Marks H-5 session WhatsApp confirmation as sent in Supabase (plus localStorage fallback).
 */
export async function markWaH5Sent(id: string): Promise<{ ok: boolean; savedToDb: boolean }> {
  saveLocalWaH5Sent(id);

  if (!isSupabaseEnabled || !supabase) {
    return { ok: true, savedToDb: false };
  }

  const { error } = await supabase
    .from('peserta')
    .update({ status_wa_h5: 'Terkirim', updated_at: new Date().toISOString() })
    .eq('id', id);

  if (error) {
    if (isMissingSchemaError(error)) {
      return { ok: true, savedToDb: false };
    }
    throw new Error(`Gagal menyimpan status WA H-5: ${error.message}`);
  }

  return { ok: true, savedToDb: true };
}

/**
 * Resets all participants' WA Info Sesi (`status_wa_h5`) back to 'Belum Dikirim'
 * so committee members can send updated schedule notifications cleanly to everyone.
 */
export async function resetAllWaH5Status(): Promise<{ ok: boolean }> {
  try {
    localStorage.removeItem(WA_H5_LOCAL_SENT_KEY);
    localStorage.removeItem('khitan_wa_h5_sent_v1');
  } catch {
    // ignore storage limits
  }

  if (!isSupabaseEnabled || !supabase) {
    return { ok: true };
  }

  const { error } = await supabase
    .from('peserta')
    .update({ status_wa_h5: 'Belum Dikirim', updated_at: new Date().toISOString() })
    .neq('id', '');

  if (error && !isMissingSchemaError(error)) {
    throw new Error(`Gagal mereset status WA Info Sesi: ${error.message}`);
  }

  return { ok: true };
}

let migrationPromise: Promise<boolean> | null = null;

/**
 * One-time safe migration when moving from the old 4-session schedule to the 2-session schedule:
 * resets `status_wa_h5` back to 'Belum Dikirim' and updates stale 4-session config in DB once.
 */
export async function ensureWaH5BroadcastResetOnce(): Promise<boolean> {
  try {
    if (localStorage.getItem(WA_H5_MIGRATION_KEY) === 'done') {
      return false;
    }
  } catch {
    // proceed
  }

  if (migrationPromise) return migrationPromise;

  migrationPromise = (async () => {
    try {
      try {
        localStorage.removeItem('khitan_session_config_v1');
        localStorage.removeItem('khitan_wa_h5_sent_v1');
      } catch {
        // ignore storage errors
      }

      if (!isSupabaseEnabled || !supabase) {
        try {
          localStorage.removeItem(WA_H5_LOCAL_SENT_KEY);
          localStorage.setItem(WA_H5_MIGRATION_KEY, 'done');
        } catch {
          // ignore
        }
        return true;
      }

      const { data: markerRow, error: markerErr } = await supabase
        .from('pengaturan_sesi')
        .select('id')
        .eq('id', WA_H5_MIGRATION_ROW_ID)
        .maybeSingle();

      if (markerErr) {
        if (isMissingSchemaError(markerErr)) {
          await resetAllWaH5Status();
          try {
            localStorage.setItem(WA_H5_MIGRATION_KEY, 'done');
          } catch {
            // ignore
          }
          return true;
        }
        return false;
      }

      if (markerRow) {
        try {
          localStorage.setItem(WA_H5_MIGRATION_KEY, 'done');
        } catch {
          // ignore
        }
        return false;
      }

      // First device to open after the 2-session update: reset WA Info Sesi & migrate session config in DB
      await resetAllWaH5Status();

      const nowIso = new Date().toISOString();
      const { data: defaultCfgRow } = await supabase
        .from('pengaturan_sesi')
        .select('config')
        .eq('id', 'default')
        .maybeSingle();

      const active2Sessions =
        Array.isArray(defaultCfgRow?.config) && defaultCfgRow.config.length === 2
          ? (defaultCfgRow.config as SessionConfigItem[])
          : DEFAULT_SESSION_CONFIG;

      saveLocalSessionConfig(active2Sessions);

      await supabase
        .from('pengaturan_sesi')
        .upsert({ id: 'default', config: active2Sessions, updated_at: nowIso }, { onConflict: 'id' });

      // Update peserta.sesi labels in Supabase to match the new 2-session schedule
      const { data: idRows } = await supabase.from('peserta').select('id');
      if (idRows && idRows.length > 0) {
        for (const session of active2Sessions) {
          const ids = (idRows as { id: string }[])
            .filter((r) => resolveParticipantSession({ id: r.id }, active2Sessions).id === session.id)
            .map((r) => r.id);
          if (ids.length > 0) {
            await supabase
              .from('peserta')
              .update({ sesi: formatSessionLabel(session), updated_at: nowIso })
              .in('id', ids);
          }
        }
      }

      await supabase
        .from('pengaturan_sesi')
        .upsert(
          { id: WA_H5_MIGRATION_ROW_ID, config: { resetAt: nowIso }, updated_at: nowIso },
          { onConflict: 'id' }
        );

      try {
        localStorage.setItem(WA_H5_MIGRATION_KEY, 'done');
      } catch {
        // ignore
      }

      return true;
    } catch {
      return false;
    } finally {
      migrationPromise = null;
    }
  })();

  return migrationPromise;
}

/**
 * Resets a participant's check-in & medical status back to Belum Hadir (for clearing test/simulation data).
 */
export async function resetParticipantCheckin(id: string): Promise<{ ok: boolean }> {
  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase
      .from('peserta')
      .update({
        status_kehadiran: 'Belum Hadir',
        no_urut: null,
        jam_datang: '',
        status_tindakan: 'Menunggu',
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) {
      throw new Error(`Gagal mereset status peserta: ${error.message}`);
    }
    setGiftPickupStatus(id, false).catch(() => {});
    return { ok: true };
  }

  await gasApi.updateTindakanStatus(id, 'Menunggu');
  setGiftPickupStatus(id, false).catch(() => {});
  return { ok: true };
}

/**
 * Subscribe to real-time changes on the Supabase `peserta` table.
 * Returns an unsubscribe function (no-op when running in GAS-only mode).
 */
export function subscribePesertaRealtime(onChange: () => void): () => void {
  if (!isSupabaseEnabled || !supabase) {
    return () => {};
  }

  const client = supabase;
  let debounceTimer: number | null = null;
  const triggerDebounced = () => {
    if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      onChange();
    }, 250);
  };

  const channel = client
    .channel(`peserta-live-${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'peserta' },
      () => {
        triggerDebounced();
      }
    )
    .subscribe();

  return () => {
    if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    client.removeChannel(channel).catch(() => {});
  };
}

const TV_CALLOUT_CHANNEL = 'khitan-tv-callout';

export interface RecallCalloutPayload {
  noUrut: string;
  namaAnak: string;
  nonce: string;
}

/**
 * Broadcasts a manual "Panggil Ulang Suara" event across all connected Live Monitor TV screens
 * (via Supabase Realtime Broadcast) and same-browser tabs (via BroadcastChannel).
 */
export async function broadcastRecallCallout(item: {
  noUrut: string;
  namaAnak: string;
}): Promise<void> {
  const payload: RecallCalloutPayload = {
    noUrut: item.noUrut,
    namaAnak: item.namaAnak,
    nonce: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(TV_CALLOUT_CHANNEL);
      bc.postMessage(payload);
      bc.close();
    } catch {
      // Ignore same-browser broadcast failures
    }
  }

  if (!isSupabaseEnabled || !supabase) return;

  const client = supabase;
  const channel = client.channel(TV_CALLOUT_CHANNEL);
  await new Promise<void>((resolve) => {
    const timeout = window.setTimeout(() => {
      client.removeChannel(channel).catch(() => {});
      resolve();
    }, 2500);

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        channel
          .send({
            type: 'broadcast',
            event: 'recall',
            payload,
          })
          .finally(() => {
            window.clearTimeout(timeout);
            window.setTimeout(() => {
              client.removeChannel(channel).catch(() => {});
            }, 350);
            resolve();
          });
      }
    });
  });
}

/**
 * Subscribes Live Monitor TV to manual "Panggil Ulang Suara" callouts.
 */
export function subscribeRecallCallouts(
  onRecall: (payload: RecallCalloutPayload) => void
): () => void {
  const seenNonces = new Set<string>();
  const handlePayload = (payload: RecallCalloutPayload | undefined) => {
    if (!payload?.noUrut || !payload?.nonce) return;
    if (seenNonces.has(payload.nonce)) return;
    seenNonces.add(payload.nonce);
    if (seenNonces.size > 40) {
      const first = seenNonces.values().next().value;
      if (first) seenNonces.delete(first);
    }
    onRecall(payload);
  };

  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      bc = new BroadcastChannel(TV_CALLOUT_CHANNEL);
      bc.onmessage = (event) => handlePayload(event.data as RecallCalloutPayload);
    } catch {
      bc = null;
    }
  }

  if (!isSupabaseEnabled || !supabase) {
    return () => {
      bc?.close();
    };
  }

  const client = supabase;
  const channel = client
    .channel(TV_CALLOUT_CHANNEL)
    .on('broadcast', { event: 'recall' }, (msg) => {
      handlePayload(msg.payload as RecallCalloutPayload);
    })
    .subscribe();

  return () => {
    bc?.close();
    client.removeChannel(channel).catch(() => {});
  };
}

function getGiftNowWib(): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(new Date())
    .replace(/\./g, ':');
}

export function getLocalGiftPickups(): GiftPickupMap {
  try {
    const raw = localStorage.getItem(GIFT_PICKUPS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as GiftPickupMap;
    }
    return {};
  } catch {
    return {};
  }
}

function saveLocalGiftPickups(map: GiftPickupMap): void {
  try {
    localStorage.setItem(GIFT_PICKUPS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage limits
  }
}

function parseGiftRecord(raw: unknown): GiftPickupRecord {
  const obj = raw as { claimed?: unknown; jamAmbil?: unknown } | null | undefined;
  return {
    claimed: Boolean(obj?.claimed),
    jamAmbil: typeof obj?.jamAmbil === 'string' ? obj.jamAmbil : '',
  };
}

/**
 * Loads gift pickup records from Supabase (`pengaturan_sesi` rows prefixed with `bingkisan_`)
 * with instant localStorage fallback so it works with zero extra SQL migrations.
 */
export async function fetchGiftPickups(): Promise<GiftPickupMap> {
  const localMap = getLocalGiftPickups();
  if (!isSupabaseEnabled || !supabase) {
    return localMap;
  }

  const { data, error } = await supabase
    .from('pengaturan_sesi')
    .select('id, config')
    .like('id', `${GIFT_ROW_PREFIX}%`);

  if (error) {
    return localMap;
  }

  const nextMap: GiftPickupMap = {};
  for (const row of (data ?? []) as { id: string; config: unknown }[]) {
    if (!row.id?.startsWith(GIFT_ROW_PREFIX)) continue;
    const participantId = row.id.slice(GIFT_ROW_PREFIX.length);
    const parsed = parseGiftRecord(row.config);
    if (parsed.claimed) {
      nextMap[participantId] = parsed;
    }
  }

  saveLocalGiftPickups(nextMap);
  return nextMap;
}

/**
 * Marks a participant's gift pickup status (`claimed = true/false`) and syncs across all open devices.
 */
export async function setGiftPickupStatus(
  participantId: string,
  claimed: boolean
): Promise<GiftPickupRecord> {
  const record: GiftPickupRecord = {
    claimed,
    jamAmbil: claimed ? getGiftNowWib() : '',
  };

  const currentMap = getLocalGiftPickups();
  if (claimed) {
    currentMap[participantId] = record;
  } else {
    delete currentMap[participantId];
  }
  saveLocalGiftPickups(currentMap);

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(GIFT_PICKUPS_CHANNEL);
      bc.postMessage({ participantId, record });
      bc.close();
    } catch {
      // ignore BroadcastChannel limits
    }
  }

  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('pengaturan_sesi').upsert(
      {
        id: `${GIFT_ROW_PREFIX}${participantId}`,
        config: record,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (error && !isMissingSchemaError(error)) {
      throw new Error(`Gagal menyimpan status bingkisan: ${error.message}`);
    }
  }

  return record;
}

/**
 * Subscribes to real-time gift pickup check-off changes across all committee devices.
 */
export function subscribeGiftPickupsRealtime(
  onDelta: (participantId: string, record: GiftPickupRecord) => void
): () => void {
  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      bc = new BroadcastChannel(GIFT_PICKUPS_CHANNEL);
      bc.onmessage = (event) => {
        const msg = event.data as { participantId?: string; record?: GiftPickupRecord } | undefined;
        if (msg?.participantId && msg.record) {
          onDelta(msg.participantId, parseGiftRecord(msg.record));
        }
      };
    } catch {
      bc = null;
    }
  }

  if (!isSupabaseEnabled || !supabase) {
    return () => {
      bc?.close();
    };
  }

  const client = supabase;
  const channel = client
    .channel(`gift-pickups-live-${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'pengaturan_sesi' },
      (payload) => {
        const nextRow = payload.new as { id?: string; config?: unknown } | undefined;
        if (!nextRow?.id?.startsWith(GIFT_ROW_PREFIX)) return;
        const participantId = nextRow.id.slice(GIFT_ROW_PREFIX.length);
        const parsed = parseGiftRecord(nextRow.config);
        const map = getLocalGiftPickups();
        if (parsed.claimed) {
          map[participantId] = parsed;
        } else {
          delete map[participantId];
        }
        saveLocalGiftPickups(map);
        onDelta(participantId, parsed);
      }
    )
    .subscribe();

  return () => {
    bc?.close();
    client.removeChannel(channel).catch(() => {});
  };
}

export interface WaFotoState {
  driveUrl: string;
  sentMap: Record<string, boolean>;
  scanSummary: DriveScanSummary | null;
}

function parseDriveScanSummary(raw: unknown): DriveScanSummary | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<DriveScanSummary>;
  if (typeof obj.folderId !== 'string' || !obj.folderId.trim()) return null;
  if (obj.folderId === OLD_PHOTOBOOTH_FOLDER_ID) return null;
  if (!obj.matches || typeof obj.matches !== 'object' || Array.isArray(obj.matches)) return null;
  return {
    folderId: obj.folderId,
    scannedAt: typeof obj.scannedAt === 'string' ? obj.scannedAt : '',
    totalEntries: typeof obj.totalEntries === 'number' ? obj.totalEntries : 0,
    matches: obj.matches,
    unmatchedEntries: Array.isArray(obj.unmatchedEntries) ? obj.unmatchedEntries : [],
  };
}

export function getLocalWaFotoScan(): DriveScanSummary | null {
  try {
    const raw = localStorage.getItem(WA_FOTO_SCAN_STORAGE_KEY);
    if (!raw) return null;
    return parseDriveScanSummary(JSON.parse(raw));
  } catch {
    return null;
  }
}

function saveLocalWaFotoScan(summary: DriveScanSummary | null): void {
  try {
    if (!summary) {
      localStorage.removeItem(WA_FOTO_SCAN_STORAGE_KEY);
    } else {
      localStorage.setItem(WA_FOTO_SCAN_STORAGE_KEY, JSON.stringify(summary));
    }
  } catch {
    // ignore storage errors
  }
}

export function getLocalWaFotoState(): WaFotoState {
  let driveUrl = DEFAULT_PHOTOBOOTH_DRIVE_URL;
  let sentMap: Record<string, boolean> = {};
  try {
    const rawUrl = localStorage.getItem(WA_FOTO_URL_STORAGE_KEY);
    if (rawUrl && rawUrl.trim()) {
      driveUrl = normalizePhotoboothDriveUrl(rawUrl);
    }
  } catch {
    // ignore storage errors
  }
  try {
    const rawSent = localStorage.getItem(WA_FOTO_SENT_STORAGE_KEY);
    if (rawSent) {
      const parsed = JSON.parse(rawSent);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        sentMap = parsed as Record<string, boolean>;
      }
    }
  } catch {
    // ignore storage errors
  }
  return { driveUrl, sentMap, scanSummary: getLocalWaFotoScan() };
}

function saveLocalWaFotoUrl(driveUrl: string): string {
  const safe = normalizePhotoboothDriveUrl(driveUrl);
  try {
    localStorage.setItem(WA_FOTO_URL_STORAGE_KEY, safe);
  } catch {
    // ignore storage errors
  }
  return safe;
}

function saveLocalWaFotoSentMap(sentMap: Record<string, boolean>): void {
  try {
    localStorage.setItem(WA_FOTO_SENT_STORAGE_KEY, JSON.stringify(sentMap));
  } catch {
    // ignore storage errors
  }
}

/**
 * Loads photobooth Drive URL, non-token scan summary, and per-participant sent status
 * from Supabase `pengaturan_sesi` (zero SQL migration needed) with localStorage fallback.
 */
export async function fetchWaFotoState(): Promise<WaFotoState> {
  const localState = getLocalWaFotoState();
  if (!isSupabaseEnabled || !supabase) {
    return localState;
  }

  const [urlRes, scanRes, sentRes] = await Promise.all([
    supabase
      .from('pengaturan_sesi')
      .select('config')
      .eq('id', WA_FOTO_URL_ROW_ID)
      .maybeSingle(),
    supabase
      .from('pengaturan_sesi')
      .select('config')
      .eq('id', WA_FOTO_SCAN_ROW_ID)
      .maybeSingle(),
    supabase
      .from('pengaturan_sesi')
      .select('id, config')
      .like('id', `${WA_FOTO_SENT_ROW_PREFIX}%`),
  ]);

  let driveUrl = localState.driveUrl;
  if (!urlRes.error && urlRes.data?.config) {
    const rawUrl = (urlRes.data.config as { driveUrl?: unknown }).driveUrl;
    if (typeof rawUrl === 'string' && rawUrl.trim()) {
      const normalized = normalizePhotoboothDriveUrl(rawUrl);
      driveUrl = saveLocalWaFotoUrl(normalized);
      if (rawUrl.includes(OLD_PHOTOBOOTH_FOLDER_ID)) {
        // Persist upgraded URL once in Supabase so other devices don't keep loading the old link
        saveWaFotoDriveUrl(normalized).catch(() => {});
      }
    }
  }

  let scanSummary = localState.scanSummary;
  if (!scanRes.error && scanRes.data) {
    const parsed = parseDriveScanSummary(scanRes.data.config);
    scanSummary = parsed;
    saveLocalWaFotoScan(parsed);
  }

  let sentMap = localState.sentMap;
  if (!sentRes.error && sentRes.data) {
    const nextMap: Record<string, boolean> = {};
    for (const row of sentRes.data as { id: string; config: unknown }[]) {
      if (!row.id?.startsWith(WA_FOTO_SENT_ROW_PREFIX)) continue;
      const pid = row.id.slice(WA_FOTO_SENT_ROW_PREFIX.length);
      if (Boolean((row.config as { sent?: unknown } | null)?.sent)) {
        nextMap[pid] = true;
      }
    }
    sentMap = nextMap;
    saveLocalWaFotoSentMap(nextMap);
  }

  return { driveUrl, sentMap, scanSummary };
}

/**
 * Saves non-token Google Drive scan match metadata so all committee devices immediately
 * see the filtered "Ada Fotonya" list without requiring every phone to sign into Google.
 */
export async function saveWaFotoScan(summary: DriveScanSummary | null): Promise<void> {
  saveLocalWaFotoScan(summary);

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(WA_FOTO_CHANNEL);
      bc.postMessage({ type: 'scan', scanSummary: summary });
      bc.close();
    } catch {
      // ignore
    }
  }

  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('pengaturan_sesi').upsert(
      {
        id: WA_FOTO_SCAN_ROW_ID,
        config: summary ?? { cleared: true },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (error && !isMissingSchemaError(error)) {
      throw new Error(`Gagal menyimpan hasil scan Drive: ${error.message}`);
    }
  }
}

/**
 * Saves the Google Drive photobooth folder URL across all committee devices.
 */
export async function saveWaFotoDriveUrl(driveUrl: string): Promise<string> {
  const safe = saveLocalWaFotoUrl(driveUrl);

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(WA_FOTO_CHANNEL);
      bc.postMessage({ type: 'url', driveUrl: safe });
      bc.close();
    } catch {
      // ignore
    }
  }

  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('pengaturan_sesi').upsert(
      {
        id: WA_FOTO_URL_ROW_ID,
        config: { driveUrl: safe },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (error && !isMissingSchemaError(error)) {
      throw new Error(`Gagal menyimpan link Google Drive: ${error.message}`);
    }
  }

  return safe;
}

/**
 * Marks a participant's WA Foto Photobooth delivery status and broadcasts to other committee devices.
 */
export async function markWaFotoSent(participantId: string, sent = true): Promise<void> {
  const current = getLocalWaFotoState().sentMap;
  if (sent) {
    current[participantId] = true;
  } else {
    delete current[participantId];
  }
  saveLocalWaFotoSentMap(current);

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(WA_FOTO_CHANNEL);
      bc.postMessage({ type: 'sent', participantId, sent });
      bc.close();
    } catch {
      // ignore
    }
  }

  if (isSupabaseEnabled && supabase) {
    const { error } = await supabase.from('pengaturan_sesi').upsert(
      {
        id: `${WA_FOTO_SENT_ROW_PREFIX}${participantId}`,
        config: { sent, sentAt: sent ? new Date().toISOString() : '' },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (error && !isMissingSchemaError(error)) {
      throw new Error(`Gagal menyimpan status WA Foto: ${error.message}`);
    }
  }
}

/**
 * Resets all WA Foto Photobooth sent statuses back to Belum Dikirim.
 */
export async function resetAllWaFotoStatus(participantIds: string[]): Promise<void> {
  saveLocalWaFotoSentMap({});

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(WA_FOTO_CHANNEL);
      bc.postMessage({ type: 'reset' });
      bc.close();
    } catch {
      // ignore
    }
  }

  if (!isSupabaseEnabled || !supabase || participantIds.length === 0) return;

  const nowIso = new Date().toISOString();
  const rows = participantIds.map((id) => ({
    id: `${WA_FOTO_SENT_ROW_PREFIX}${id}`,
    config: { sent: false, sentAt: '' },
    updated_at: nowIso,
  }));

  const chunkSize = 100;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const { error } = await supabase
      .from('pengaturan_sesi')
      .upsert(rows.slice(i, i + chunkSize), { onConflict: 'id' });
    if (error && !isMissingSchemaError(error)) {
      throw new Error(`Gagal mereset status WA Foto: ${error.message}`);
    }
  }
}

/**
 * Subscribes to live WA Foto Photobooth status, scan summary & Drive URL updates across devices & tabs.
 */
export function subscribeWaFotoRealtime(handlers: {
  onUrlChange: (driveUrl: string) => void;
  onSentDelta: (participantId: string, sent: boolean) => void;
  onScanChange?: (summary: DriveScanSummary | null) => void;
  onReset: () => void;
}): () => void {
  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      bc = new BroadcastChannel(WA_FOTO_CHANNEL);
      bc.onmessage = (event) => {
        const msg = event.data as
          | { type?: 'url'; driveUrl?: string }
          | { type?: 'sent'; participantId?: string; sent?: boolean }
          | { type?: 'scan'; scanSummary?: DriveScanSummary | null }
          | { type?: 'reset' }
          | undefined;
        if (msg?.type === 'url' && typeof msg.driveUrl === 'string') {
          handlers.onUrlChange(saveLocalWaFotoUrl(msg.driveUrl));
        } else if (msg?.type === 'sent' && msg.participantId) {
          handlers.onSentDelta(msg.participantId, Boolean(msg.sent));
        } else if (msg?.type === 'scan') {
          const parsed = parseDriveScanSummary(msg.scanSummary);
          saveLocalWaFotoScan(parsed);
          handlers.onScanChange?.(parsed);
        } else if (msg?.type === 'reset') {
          saveLocalWaFotoSentMap({});
          handlers.onReset();
        }
      };
    } catch {
      bc = null;
    }
  }

  if (!isSupabaseEnabled || !supabase) {
    return () => {
      bc?.close();
    };
  }

  const client = supabase;
  const channel = client
    .channel(`wa-foto-live-${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'pengaturan_sesi' },
      (payload) => {
        const nextRow = payload.new as { id?: string; config?: unknown } | undefined;
        if (!nextRow?.id) return;
        if (nextRow.id === WA_FOTO_URL_ROW_ID) {
          const rawUrl = (nextRow.config as { driveUrl?: unknown } | null)?.driveUrl;
          if (typeof rawUrl === 'string' && rawUrl.trim()) {
            handlers.onUrlChange(saveLocalWaFotoUrl(rawUrl));
          }
          return;
        }
        if (nextRow.id === WA_FOTO_SCAN_ROW_ID) {
          const parsed = parseDriveScanSummary(nextRow.config);
          saveLocalWaFotoScan(parsed);
          handlers.onScanChange?.(parsed);
          return;
        }
        if (nextRow.id.startsWith(WA_FOTO_SENT_ROW_PREFIX)) {
          const pid = nextRow.id.slice(WA_FOTO_SENT_ROW_PREFIX.length);
          const sent = Boolean((nextRow.config as { sent?: unknown } | null)?.sent);
          const current = getLocalWaFotoState().sentMap;
          if (sent) {
            current[pid] = true;
          } else {
            delete current[pid];
          }
          saveLocalWaFotoSentMap(current);
          handlers.onSentDelta(pid, sent);
        }
      }
    )
    .subscribe();

  return () => {
    bc?.close();
    client.removeChannel(channel).catch(() => {});
  };
}

