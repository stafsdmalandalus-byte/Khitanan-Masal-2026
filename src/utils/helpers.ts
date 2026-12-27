import type {
  ActionStatus,
  GiftPickupMap,
  MedicalCheckResult,
  MedicalWarningItem,
  Participant,
  SessionConfigItem,
} from '../types';

export const LOGO_DARUL_IMAN = '/assets/aistudio/LOGO_YAYASANN_88c252c0.png';
export const LOGO_AL_ANDALUS = '/assets/aistudio/image_5efbdc2d.png';
export const LOGO_KAB_BOGOR = '/assets/aistudio/image_dbbb1771.png';
export const LOGO_YIAF = '/assets/aistudio/YIAF_6bf6b3fe.png';
export const LOGO_NUR_HIDAYAH = '/assets/aistudio/NUR_HIDAYAH_BARU_5e8e1025.png';
export const LOGO_MARKAZ = '/assets/aistudio/000_Markaz_Putih_a8f778c8.png';
export const LOGO_KREATIF = '/assets/aistudio/IMG_2508_5a3369df.PNG';

const IGNORED_MEDICAL_VALUES = new Set([
  '',
  '-',
  '--',
  '---',
  'tidak',
  'tidak ada',
  'tdk',
  'tdk ada',
  'nihil',
  'none',
  'no',
  'n/a',
  'na',
  '0',
]);

function isMeaningfulMedicalValue(raw?: string | null): boolean {
  if (raw == null) return false;
  const cleaned = String(raw)
    .trim()
    .toLowerCase()
    .replace(/[.!?,;]+$/g, '')
    .replace(/\s+/g, ' ');
  return !IGNORED_MEDICAL_VALUES.has(cleaned);
}

export function checkMedicalWarnings(
  participant: Pick<Participant, 'alergi' | 'penyakit' | 'pendarahan'>
): MedicalCheckResult {
  const items: MedicalWarningItem[] = [];

  if (isMeaningfulMedicalValue(participant.alergi)) {
    items.push({ label: 'Alergi', value: participant.alergi.trim() });
  }
  if (isMeaningfulMedicalValue(participant.penyakit)) {
    items.push({ label: 'Riwayat Penyakit', value: participant.penyakit.trim() });
  }
  if (isMeaningfulMedicalValue(participant.pendarahan)) {
    items.push({ label: 'Riwayat Pendarahan', value: participant.pendarahan.trim() });
  }

  return {
    hasWarning: items.length > 0,
    items,
  };
}

export function formatQueueNumber(raw?: string | number | null): string {
  if (raw === null || raw === undefined) return '-';
  const str = String(raw).trim();
  if (!str || str === '-' || str === '0') return '-';
  if (/^\d+$/.test(str)) {
    return str.padStart(3, '0');
  }
  return str;
}

export function parseQueueNumber(raw?: string | number | null): number {
  if (raw === null || raw === undefined) return Number.MAX_SAFE_INTEGER;
  const match = String(raw).match(/\d+/);
  if (!match) return Number.MAX_SAFE_INTEGER;
  return parseInt(match[0], 10);
}

export function isWaSent(statusWa?: string | null): boolean {
  if (!statusWa) return false;
  const normalized = statusWa.trim().toLowerCase();
  return (
    normalized === 'terkirim' ||
    normalized === 'sudah' ||
    normalized === 'sudah dikirim' ||
    normalized === 'sent' ||
    normalized === 'ya' ||
    normalized === 'true'
  );
}

export function isCheckedIn(statusKehadiran?: string | null): boolean {
  if (!statusKehadiran) return false;
  return statusKehadiran.trim().toLowerCase() === 'hadir';
}

export function normalizeActionStatus(raw?: string | null): ActionStatus {
  const normalized = (raw || '').trim().toLowerCase();
  if (normalized === 'sedang ditangani' || normalized === 'ditangani' || normalized === 'proses') {
    return 'Sedang Ditangani';
  }
  if (normalized === 'selesai' || normalized === 'done') {
    return 'Selesai';
  }
  return 'Menunggu';
}

export function normalizeWaPhone(raw?: string | null): string {
  if (!raw) return '';
  // Handle pasted cells containing multiple numbers like "0812xxx / 0856xxx" or "0812xxx, 0856xxx"
  const firstSegment = String(raw).split(/[/,;\n]|atau/i)[0] ?? '';
  let digits = firstSegment.replace(/\D/g, '');
  if (!digits) return '';

  // Fix common copy-paste typo "6208..." -> "628..."
  if (digits.startsWith('6208')) {
    digits = '62' + digits.slice(3);
  } else if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    // Google Sheets frequently strips leading 0 from numeric phone columns
    digits = '62' + digits;
  }

  return digits.length >= 9 ? digits : '';
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  // Prevent CSV formula injection when opening in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportParticipantsCsv(
  participants: Participant[],
  sessions: SessionConfigItem[] = DEFAULT_SESSION_CONFIG,
  giftPickups: GiftPickupMap = {}
): void {
  const headers = [
    'ID Peserta',
    'Nama Anak',
    'Usia',
    'Nama Ayah/Wali',
    'Alamat',
    'No. WhatsApp',
    'Sumber',
    'Jadwal Sesi',
    'Status WA Awal',
    'Status WA H-5',
    'Status Kehadiran',
    'No. Urut',
    'Jam Datang',
    'Status Tindakan',
    'Status Bingkisan',
    'Berat Badan',
    'Tinggi Badan',
    'Alergi',
    'Riwayat Penyakit',
    'Riwayat Pendarahan',
    'Catatan Medis Khusus',
  ];

  const rows = participants.map((p) => {
    const med = checkMedicalWarnings(p);
    const session = resolveParticipantSession(p, sessions);
    const gift = giftPickups[p.id];
    const giftLabel = gift?.claimed
      ? gift.jamAmbil
        ? `Sudah Ambil (${gift.jamAmbil} WIB)`
        : 'Sudah Ambil'
      : isCheckedIn(p.statusKehadiran) && p.statusTindakan === 'Selesai'
        ? 'Siap Ambil'
        : 'Belum';
    return [
      p.id,
      p.namaAnak,
      p.usia,
      p.namaAyah,
      p.alamat,
      p.wa,
      p.sumber,
      p.sesi || formatSessionLabel(session),
      isWaSent(p.statusWa) ? 'Terkirim' : 'Belum Dikirim',
      isWaSent(p.statusWaH5) ? 'Terkirim' : 'Belum Dikirim',
      isCheckedIn(p.statusKehadiran) ? 'Hadir' : 'Belum Hadir',
      formatQueueNumber(p.noUrut),
      p.jamDatang || '-',
      isCheckedIn(p.statusKehadiran) ? p.statusTindakan : '-',
      giftLabel,
      p.beratBadan || '-',
      p.tinggiBadan || '-',
      p.alergi || '-',
      p.penyakit || '-',
      p.pendarahan || '-',
      med.hasWarning ? med.items.map((i) => `${i.label}: ${i.value}`).join('; ') : 'Tidak ada',
    ].map(escapeCsvCell);
  });

  const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  const link = document.createElement('a');
  link.href = url;
  link.download = `Rekap-Khitan-Massal-2026-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildWhatsappUrl(peserta: Pick<Participant, 'id' | 'namaAnak' | 'wa'>): string {
  const phone = normalizeWaPhone(peserta.wa);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pesan = `Assalamu'alaikum warahmatullahi wabarakatuh.

Yth. Bapak/Ibu Wali dari ananda *${peserta.namaAnak}*,

Alhamdulillah, pendaftaran putra Bapak/Ibu sebagai peserta *Khitan Massal 2026* telah kami terima dan terkonfirmasi.

📅 *Hari/Tanggal:* Senin, 28 Desember 2026
⏰ *Waktu:* 08.00 – 17.00 WIB (Selesai)
📍 *Lokasi:* Pesantren Islam Internasional Al-Andalus Putri
🆔 *ID Peserta:* ${peserta.id}

Silakan buka dan simpan *Kartu Kedatangan Digital* ananda melalui tautan berikut untuk ditunjukkan saat registrasi ulang di Hari H (pengambilan nomor urut):
👉 ${origin}/?id=${peserta.id}

*Catatan Persiapan:*
- Mohon ananda sudah sarapan sebelum datang.
- Mengenakan sarung atau celana yang longgar.
- Menunjukkan Kartu Kedatangan (bisa lewat HP atau dicetak) di meja registrasi.

Wassalamu'alaikum warahmatullahi wabarakatuh.
*Panitia Khitan Massal 2026*
*Pesantren Islam Internasional Al-Andalus Putri & Pemdes Balekambang*`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(pesan)}`;
}

export function extractParticipantIdFromQr(decodedText: string): string {
  const trimmed = decodedText.trim();
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const idParam = url.searchParams.get('id');
      if (idParam) return idParam.trim().toUpperCase();
    }
  } catch {
    // Not a URL, fall through to raw ID parsing
  }
  const match = trimmed.match(/KHT-\d+/i);
  if (match) return match[0].toUpperCase();
  return trimmed.toUpperCase();
}

export function formatUsia(usia?: string | number | null): string {
  if (usia === null || usia === undefined) return '-';
  const str = String(usia).trim();
  if (!str || str === '-') return '-';
  if (/^\d+([.,]\d+)?$/.test(str)) {
    return `${str} Tahun`;
  }
  return str;
}

export const DEFAULT_SESSION_CONFIG: SessionConfigItem[] = [
  { id: 1, nama: 'Sesi 1', jam: '08.00 – 10.00 WIB', minUrutDaftar: 1, maxUrutDaftar: 14 },
  { id: 2, nama: 'Sesi 2', jam: '10.00 – 12.00 WIB', minUrutDaftar: 15, maxUrutDaftar: 28 },
  { id: 3, nama: 'Sesi 3', jam: '13.00 – 15.00 WIB', minUrutDaftar: 29, maxUrutDaftar: 41 },
  { id: 4, nama: 'Sesi 4', jam: '15.00 – 17.00 WIB', minUrutDaftar: 42, maxUrutDaftar: null },
];

export function parseRegistrationNumber(id: string): number {
  const match = String(id || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : Number.MAX_SAFE_INTEGER;
}

export function formatSessionLabel(session: SessionConfigItem): string {
  return `${session.nama} (${session.jam})`;
}

/**
 * Resolves which session (1–4) a participant belongs to based on registration ID number (KHT-001 -> 1).
 * Falls back gracefully to Sesi 4 for newer registration numbers beyond configured bounds.
 */
export function resolveParticipantSession(
  participant: Pick<Participant, 'id'>,
  sessions: SessionConfigItem[]
): SessionConfigItem {
  const safeSessions = sessions.length === 4 ? sessions : DEFAULT_SESSION_CONFIG;
  const regNum = parseRegistrationNumber(participant.id);

  if (regNum !== Number.MAX_SAFE_INTEGER) {
    for (const s of safeSessions) {
      const upperOk = s.maxUrutDaftar === null || regNum <= s.maxUrutDaftar;
      if (regNum >= s.minUrutDaftar && upperOk) {
        return s;
      }
    }
  }

  return safeSessions[safeSessions.length - 1];
}

/**
 * Splits all participants evenly across 4 sessions by ascending registration ID order,
 * preserving each session's configured jam.
 */
export function buildBalancedSessionConfig(
  participants: Pick<Participant, 'id'>[],
  currentConfig: SessionConfigItem[] = DEFAULT_SESSION_CONFIG
): SessionConfigItem[] {
  const sortedNums = participants
    .map((p) => parseRegistrationNumber(p.id))
    .filter((n) => n !== Number.MAX_SAFE_INTEGER)
    .sort((a, b) => a - b);

  const times =
    currentConfig.length === 4
      ? currentConfig.map((c) => c.jam)
      : DEFAULT_SESSION_CONFIG.map((c) => c.jam);

  if (sortedNums.length < 4) {
    return DEFAULT_SESSION_CONFIG.map((item, idx) => ({
      ...item,
      jam: times[idx] || item.jam,
    }));
  }

  const total = sortedNums.length;
  const baseSize = Math.floor(total / 4);
  const remainder = total % 4;
  const sizes = [0, 1, 2, 3].map((i) => baseSize + (i < remainder ? 1 : 0));

  const end1 = sortedNums[sizes[0] - 1];
  const start2 = sortedNums[sizes[0]];
  const end2 = sortedNums[sizes[0] + sizes[1] - 1];
  const start3 = sortedNums[sizes[0] + sizes[1]];
  const end3 = sortedNums[sizes[0] + sizes[1] + sizes[2] - 1];
  const start4 = sortedNums[sizes[0] + sizes[1] + sizes[2]];

  return [
    { id: 1, nama: 'Sesi 1', jam: times[0], minUrutDaftar: sortedNums[0], maxUrutDaftar: end1 },
    { id: 2, nama: 'Sesi 2', jam: times[1], minUrutDaftar: start2, maxUrutDaftar: end2 },
    { id: 3, nama: 'Sesi 3', jam: times[2], minUrutDaftar: start3, maxUrutDaftar: end3 },
    { id: 4, nama: 'Sesi 4', jam: times[3], minUrutDaftar: start4, maxUrutDaftar: null },
  ];
}

/** Returns start hour (e.g. 13 from "13.00 – 15.00 WIB") for early-arrival helper notice at Check-in. */
export function getSessionStartHour(session: SessionConfigItem): number | null {
  const match = session.jam.match(/(\d{1,2})[.:]\d{2}/);
  return match ? parseInt(match[1], 10) : null;
}

export function buildWhatsappH5Url(
  peserta: Pick<Participant, 'id' | 'namaAnak' | 'wa'>,
  session: SessionConfigItem
): string {
  const phone = normalizeWaPhone(peserta.wa);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pesan = `Assalamu'alaikum warahmatullahi wabarakatuh.

Yth. Bapak/Ibu Wali dari ananda *${peserta.namaAnak}*,

Berikut kami sampaikan informasi jadwal kedatangan ananda untuk acara *Khitan Massal 2026* yang InsyaAllah akan dilaksanakan pada:
📅 *Hari/Tanggal:* Senin, 28 Desember 2026
📍 *Lokasi:* Pesantren Islam Internasional Al-Andalus Putri

Agar proses khitan berjalan tertib, nyaman, dan ananda tidak menunggu terlalu lama di ruang tunggu, ananda terjadwal pada:

🗓️ *Jadwal Sesi Ananda:* *${session.nama}*
⏰ *Waktu Hadir:* *${session.jam}*
🆔 *ID Peserta:* ${peserta.id}

Mohon ananda hadir *15–30 menit sebelum jam sesi* tersebut dimulai (tidak perlu datang terlalu pagi bagi peserta sesi siang/sore).

*Pengingat Persiapan:*
- Pastikan ananda sudah sarapan sebelum berangkat.
- Mengenakan sarung atau celana yang longgar.
- Menunjukkan QR Code pada *Kartu Kedatangan Digital* di meja registrasi:
👉 ${origin}/?id=${peserta.id}

Semoga Allah mudahkan dan berkahi acara khitan ananda. Terima kasih atas kerja samanya.

Wassalamu'alaikum warahmatullahi wabarakatuh.
*Panitia Khitan Massal 2026*
*Pesantren Islam Internasional Al-Andalus Putri & Pemdes Balekambang*`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(pesan)}`;
}
