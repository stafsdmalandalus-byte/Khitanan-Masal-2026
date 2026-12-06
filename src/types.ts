export type ActionStatus = 'Menunggu' | 'Sedang Ditangani' | 'Selesai';

export interface Participant {
  id: string;
  namaAnak: string;
  usia: string;
  namaAyah: string;
  alamat: string;
  wa: string;
  sumber: string;
  statusWa: string;
  statusKehadiran: string;
  noUrut: string;
  jamDatang: string;
  statusTindakan: ActionStatus;
  beratBadan: string;
  tinggiBadan: string;
  alergi: string;
  penyakit: string;
  pendarahan: string;
}

export interface CardData {
  id: string;
  namaAnak: string;
  usia: string;
  namaAyah: string;
  alamat: string;
  statusKehadiran: string;
  noUrut: string;
}

export interface MonitorQueueItem {
  noUrut: string;
  namaAnak: string;
}

export interface MonitorStats {
  total: number;
  hadir: number;
  noUrutTerakhir: string;
  selesai: number;
  sedangDitangani: MonitorQueueItem[];
  antreanBerikutnya: MonitorQueueItem[];
}

export interface CheckinResult {
  ok: boolean;
  noUrut: string;
  jamDatang: string;
  alreadyCheckedIn: boolean;
  error?: string;
}

export interface MedicalWarningItem {
  label: string;
  value: string;
}

export interface MedicalCheckResult {
  hasWarning: boolean;
  items: MedicalWarningItem[];
}
