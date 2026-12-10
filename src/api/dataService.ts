import type { ActionStatus, CardData, CheckinResult, MonitorStats, Participant } from '../types';
import {
  setCachedCard,
  setCachedMonitorStats,
  setCachedParticipants,
} from '../utils/cache';
import {
  isCheckedIn,
  isWaSent,
  normalizeActionStatus,
  parseQueueNumber,
} from '../utils/helpers';
import * as gasApi from './gasApi';
import { isSupabaseEnabled, supabase } from './supabaseClient';

export { isSupabaseEnabled };

interface SupabasePesertaRow {
  id: string;
  nama_anak: string | null;
  usia: string | null;
  nama_ayah: string | null;
  alamat: string | null;
  wa: string | null;
  sumber: string | null;
  status_wa: string | null;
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

function rowToParticipant(row: SupabasePesertaRow): Participant {
  return {
    id: row.id,
    namaAnak: row.nama_anak ?? '',
    usia: row.usia ?? '',
    namaAyah: row.nama_ayah ?? '',
    alamat: row.alamat ?? '',
    wa: row.wa ?? '',
    sumber: row.sumber || 'Online',
    statusWa: row.status_wa || 'Belum Dikirim',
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

      const list = ((data ?? []) as SupabasePesertaRow[]).map(rowToParticipant);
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

/**
 * Pulls all registrants from Google Sheets (GAS ?action=list) and upserts them into Supabase.
 * Preserves live Hari H progress (statusKehadiran = Hadir, noUrut, statusTindakan) already recorded in Supabase
 * while importing any newly added/pasted registrants and updated phone/medical fields from Google Sheets.
 */
export async function syncSheetsToSupabase(): Promise<{
  totalSynced: number;
  newlyAdded: number;
}> {
  if (!isSupabaseEnabled || !supabase) {
    throw new Error('Mode Hybrid Supabase belum aktif.');
  }

  const [sheetList, existingRes] = await Promise.all([
    gasApi.fetchParticipants(),
    supabase.from('peserta').select('id, status_wa, status_kehadiran, no_urut, jam_datang, status_tindakan'),
  ]);

  if (existingRes.error) {
    if (existingRes.error.message.toLowerCase().includes('permission denied')) {
      throw new Error(
        'Izin akses tabel "peserta" di Supabase belum dibuka. Jalankan perintah GRANT di SQL Editor Supabase terlebih dahulu.'
      );
    }
    throw new Error(`Gagal membaca data Supabase: ${existingRes.error.message}`);
  }

  const existingMap = new Map<string, Partial<SupabasePesertaRow>>();
  for (const row of (existingRes.data ?? []) as Partial<SupabasePesertaRow>[]) {
    if (row.id) existingMap.set(row.id, row);
  }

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

  const payload = Array.from(uniqueSheetMap.values()).map((p) => {
    const existing = existingMap.get(p.id);
    if (!existing) newlyAdded++;

    const existingPresent = isCheckedIn(existing?.status_kehadiran);
    const sheetPresent = isCheckedIn(p.statusKehadiran);
    const sheetUrutNum = parseQueueNumber(p.noUrut);
    const safeSheetUrut = sheetUrutNum !== Number.MAX_SAFE_INTEGER ? sheetUrutNum : null;

    return {
      id: p.id,
      nama_anak: p.namaAnak,
      usia: p.usia,
      nama_ayah: p.namaAyah,
      alamat: p.alamat,
      wa: p.wa,
      sumber: p.sumber || 'Online',
      status_wa:
        isWaSent(existing?.status_wa) || isWaSent(p.statusWa) ? 'Terkirim' : 'Belum Dikirim',
      status_kehadiran:
        existingPresent || sheetPresent ? 'Hadir' : 'Belum Hadir',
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
  });

  // Upsert in clean chunks of 200 rows
  const chunkSize = 200;
  for (let i = 0; i < payload.length; i += chunkSize) {
    const chunk = payload.slice(i, i + chunkSize);
    const { error } = await supabase.from('peserta').upsert(chunk, { onConflict: 'id' });
    if (error) {
      if (error.message.toLowerCase().includes('permission denied')) {
        throw new Error(
          'Izin tulis tabel "peserta" di Supabase belum dibuka. Jalankan perintah GRANT di SQL Editor Supabase terlebih dahulu.'
        );
      }
      throw new Error(`Gagal menyinkronkan ke Supabase: ${error.message}`);
    }
  }

  return {
    totalSynced: payload.length,
    newlyAdded,
  };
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
