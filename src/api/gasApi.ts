import type { ActionStatus, CardData, CheckinResult, MonitorStats, Participant } from '../types';
import { normalizeActionStatus } from '../utils/helpers';

export const GAS_API_URL =
  'https://script.google.com/macros/s/AKfycbxTWkxhT9DIzusy7pTbhd-sUMNSjuOHyn_cjbg-L6TQzOE3SRuH9-jO-hUyqXbLU8pq/exec';

function pickString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = record[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function normalizeParticipant(raw: Record<string, unknown>): Participant {
  return {
    id: pickString(raw, ['id', 'ID', 'idPeserta', 'id_peserta']),
    namaAnak: pickString(raw, ['namaAnak', 'nama_anak', 'nama', 'NamaAnak']),
    usia: pickString(raw, ['usia', 'umur', 'Usia']),
    namaAyah: pickString(raw, ['namaAyah', 'nama_ayah', 'namaWali', 'nama_wali', 'ayah', 'NamaAyah']),
    alamat: pickString(raw, ['alamat', 'Alamat', 'domisili']),
    wa: pickString(raw, [
      'wa',
      'noWa',
      'no_wa',
      'nomorWa',
      'nomor_wa',
      'whatsapp',
      'noTelp',
      'no_telp',
      'nomorTelepon',
      'telepon',
      'telp',
      'hp',
      'noHp',
      'no_hp',
      'WA',
    ]),
    sumber: pickString(raw, ['sumber', 'Sumber', 'jalur', 'asalDaftar']) || 'Online',
    statusWa:
      pickString(raw, [
        'statusWa',
        'statusWA',
        'status_wa',
        'statusKonfirmasi',
        'status_konfirmasi',
        'konfirmasiWa',
        'waStatus',
      ]) || 'Belum Dikirim',
    statusWaH5:
      pickString(raw, ['statusWaH5', 'status_wa_h5', 'waH5', 'statusH5']) || 'Belum Dikirim',
    sesi: pickString(raw, ['sesi', 'Sesi', 'jadwalSesi', 'sesiPenanganan']),
    statusKehadiran:
      pickString(raw, ['statusKehadiran', 'status_kehadiran', 'kehadiran', 'hadir']) || 'Belum Hadir',
    noUrut: pickString(raw, ['noUrut', 'no_urut', 'nomorUrut', 'antrean']),
    jamDatang: pickString(raw, ['jamDatang', 'jam_datang', 'waktuDatang', 'waktuCheckin']),
    statusTindakan: normalizeActionStatus(
      pickString(raw, ['statusTindakan', 'status_tindakan', 'tindakan', 'statusMedis'])
    ),
    beratBadan: pickString(raw, ['beratBadan', 'berat_badan', 'berat', 'bb', 'BB']),
    tinggiBadan: pickString(raw, ['tinggiBadan', 'tinggi_badan', 'tinggi', 'tb', 'TB']),
    alergi: pickString(raw, ['alergi', 'Alergi', 'riwayatAlergi']),
    penyakit: pickString(raw, ['penyakit', 'Penyakit', 'riwayatPenyakit', 'keluhan']),
    pendarahan: pickString(raw, ['pendarahan', 'Pendarahan', 'riwayatPendarahan']),
  };
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Server merespons dengan status ${res.status}`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('Format respons server tidak valid.');
  }
}

async function postGas<T>(payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(GAS_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<T>(res);
}

export async function fetchParticipants(): Promise<Participant[]> {
  const res = await fetch(`${GAS_API_URL}?action=list&_t=${Date.now()}`, {
    method: 'GET',
    cache: 'no-store',
  });
  const json = await parseJsonResponse<{ ok: boolean; data?: Record<string, unknown>[]; error?: string }>(res);
  if (!json.ok) {
    throw new Error(json.error || 'Gagal memuat daftar peserta.');
  }
  return Array.isArray(json.data) ? json.data.map(normalizeParticipant) : [];
}

export async function fetchParticipantCard(id: string): Promise<CardData> {
  const res = await fetch(`${GAS_API_URL}?action=card&id=${encodeURIComponent(id)}&_t=${Date.now()}`, {
    method: 'GET',
    cache: 'no-store',
  });
  const json = await parseJsonResponse<{ ok: boolean; data?: Record<string, unknown>; error?: string }>(res);
  if (!json.ok || !json.data) {
    throw new Error(json.error || `Data peserta dengan ID "${id}" tidak ditemukan.`);
  }
  const raw = json.data;
  return {
    id: pickString(raw, ['id', 'ID', 'idPeserta']) || id,
    namaAnak: pickString(raw, ['namaAnak', 'nama_anak', 'nama']),
    usia: pickString(raw, ['usia', 'umur']),
    namaAyah: pickString(raw, ['namaAyah', 'nama_ayah', 'namaWali']),
    alamat: pickString(raw, ['alamat']),
    statusKehadiran: pickString(raw, ['statusKehadiran', 'status_kehadiran', 'kehadiran']),
    noUrut: pickString(raw, ['noUrut', 'no_urut', 'nomorUrut']),
  };
}

export async function fetchMonitorStats(): Promise<MonitorStats> {
  const res = await fetch(`${GAS_API_URL}?action=monitor&_t=${Date.now()}`, {
    method: 'GET',
    cache: 'no-store',
  });
  const json = await parseJsonResponse<{ ok: boolean; stats?: Record<string, unknown>; error?: string }>(res);
  if (!json.ok || !json.stats) {
    throw new Error(json.error || 'Gagal memuat data live monitor.');
  }
  const s = json.stats;
  const mapQueueList = (list: unknown) =>
    Array.isArray(list)
      ? list.map((item) => {
          const obj = (item || {}) as Record<string, unknown>;
          return {
            noUrut: pickString(obj, ['noUrut', 'no_urut', 'nomorUrut']),
            namaAnak: pickString(obj, ['namaAnak', 'nama_anak', 'nama']),
          };
        })
      : [];

  return {
    total: Number(s.total ?? 0),
    hadir: Number(s.hadir ?? 0),
    noUrutTerakhir: pickString(s, ['noUrutTerakhir', 'no_urut_terakhir']) || '-',
    selesai: Number(s.selesai ?? 0),
    sedangDitangani: mapQueueList(s.sedangDitangani),
    antreanBerikutnya: mapQueueList(s.antreanBerikutnya),
  };
}

export async function markWaSent(id: string): Promise<{ ok: boolean; error?: string }> {
  const json = await postGas<{ ok: boolean; error?: string }>({
    action: 'mark_sent',
    id,
  });
  if (!json.ok) {
    throw new Error(json.error || 'Gagal menandai status WA terkirim.');
  }
  return json;
}

export async function checkinParticipant(id: string): Promise<CheckinResult> {
  const json = await postGas<Record<string, unknown>>({
    action: 'checkin',
    id,
  });
  if (!json.ok) {
    throw new Error(String(json.error || 'Gagal melakukan check-in peserta.'));
  }
  return {
    ok: true,
    noUrut: pickString(json, ['noUrut', 'no_urut']),
    jamDatang: pickString(json, ['jamDatang', 'jam_datang']),
    alreadyCheckedIn: Boolean(json.alreadyCheckedIn),
  };
}

export async function updateTindakanStatus(
  id: string,
  statusTindakan: ActionStatus
): Promise<{ ok: boolean; error?: string }> {
  const json = await postGas<{ ok: boolean; error?: string }>({
    action: 'update_tindakan',
    id,
    statusTindakan,
  });
  if (!json.ok) {
    throw new Error(json.error || 'Gagal memperbarui status tindakan medis.');
  }
  return json;
}
