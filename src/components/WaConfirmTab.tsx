import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Database,
  ExternalLink,
  FileImage,
  Folder,
  FolderSearch,
  Link2,
  Loader2,
  LogOut,
  MessageCircle,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { markWaH5Sent, markWaSent } from '../api/dataService';
import {
  clearDriveAccessToken,
  getDriveAccessToken,
  initGoogleDriveAuth,
  signInWithGoogleDrive,
  signOutGoogleDrive,
} from '../api/googleDriveAuth';
import {
  DriveUnauthorizedError,
  formatMatchBadgeLabel,
  getQueueMatchHint,
  scanAndMatchPhotoboothDrive,
  type DriveEntry,
  type DrivePhotoMatch,
  type DriveScanSummary,
} from '../api/googleDriveService';
import type { Participant, SessionConfigItem, SessionId } from '../types';
import {
  DEFAULT_PHOTOBOOTH_DRIVE_URL,
  DOCUMENTATION_IG_REEL_URL,
  buildBalancedSessionConfig,
  buildWhatsappFotoUrl,
  buildWhatsappH5Url,
  buildWhatsappUrl,
  formatQueueNumber,
  isCheckedIn,
  isWaSent,
  normalizeWaPhone,
  parseQueueNumber,
  resolveParticipantSession,
} from '../utils/helpers';
import { ConfirmModal } from './ConfirmModal';
import { InstagramReelCard } from './InstagramReelCard';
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
  waFotoDriveUrl?: string;
  waFotoSentMap?: Record<string, boolean>;
  waFotoScanSummary?: DriveScanSummary | null;
  onSaveWaFotoUrl?: (url: string) => Promise<string>;
  onSaveWaFotoScan?: (summary: DriveScanSummary | null) => Promise<void>;
  onSetWaFotoSent?: (id: string, sent: boolean) => Promise<void>;
  onResetAllWaFoto?: () => Promise<void>;
  onUpdateLocalParticipant: (id: string, patch: Partial<Participant>) => void;
}

type WaMode = 'awal' | 'h5' | 'foto';
type WaFilter = 'semua' | 'belum' | 'terkirim';
type SessionFilter = 'semua' | SessionId;
type FotoAttendanceFilter = 'ada_foto' | 'hadir' | 'selesai' | 'semua';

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
  waFotoDriveUrl = DEFAULT_PHOTOBOOTH_DRIVE_URL,
  waFotoSentMap = {},
  waFotoScanSummary = null,
  onSaveWaFotoUrl,
  onSaveWaFotoScan,
  onSetWaFotoSent,
  onResetAllWaFoto,
  onUpdateLocalParticipant,
}: WaConfirmTabProps) {
  const { showToast } = useToast();
  const [waMode, setWaMode] = useState<WaMode>('awal');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<WaFilter>('semua');
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>('semua');
  const [fotoAttendanceFilter, setFotoAttendanceFilter] = useState<FotoAttendanceFilter>(() =>
    waFotoScanSummary && Object.keys(waFotoScanSummary.matches).length > 0 ? 'ada_foto' : 'hadir'
  );
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [resendTarget, setResendTarget] = useState<Participant | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resettingWaH5, setResettingWaH5] = useState(false);
  const [resetFotoConfirmOpen, setResetFotoConfirmOpen] = useState(false);
  const [resettingWaFoto, setResettingWaFoto] = useState(false);

  // Editable Google Drive URL for photobooth photos
  const [draftFotoUrl, setDraftFotoUrl] = useState(waFotoDriveUrl);
  const [savingFotoUrl, setSavingFotoUrl] = useState(false);

  // Google Drive Auth + Scan state (strictly in-memory OAuth token via googleDriveAuth.ts)
  const [driveUser, setDriveUser] = useState<FirebaseUser | null>(null);
  const [driveAuthLoading, setDriveAuthLoading] = useState(false);
  const [driveAuthError, setDriveAuthError] = useState<string | null>(null);
  const [scanningDrive, setScanningDrive] = useState(false);
  const [driveScanError, setDriveScanError] = useState<string | null>(null);
  const [usePersonalDriveLink, setUsePersonalDriveLink] = useState(true);
  const [includeIgReelInWa, setIncludeIgReelInWa] = useState(true);
  const [showUnmatchedDrive, setShowUnmatchedDrive] = useState(false);
  const [manualPickMap, setManualPickMap] = useState<Record<string, string>>({});

  // Editable session schedule draft for H-5 setup
  const [draftSessions, setDraftSessions] = useState<SessionConfigItem[]>(sessionConfig);
  const [showSessionEditor, setShowSessionEditor] = useState(true);
  const [savingSessions, setSavingSessions] = useState(false);

  useEffect(() => {
    setDraftSessions(sessionConfig);
  }, [sessionConfig]);

  useEffect(() => {
    setDraftFotoUrl(waFotoDriveUrl);
  }, [waFotoDriveUrl]);

  // Initialize Google Drive auth listener only when user opens WA Foto tab
  useEffect(() => {
    if (waMode !== 'foto') return;
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = initGoogleDriveAuth(
        (user) => {
          setDriveUser(user);
          setDriveAuthError(null);
        },
        () => {
          setDriveUser(null);
        }
      );
    } catch {
      setDriveUser(null);
    }
    return () => {
      unsubscribe?.();
    };
  }, [waMode]);

  const driveMatches = useMemo<Record<string, DrivePhotoMatch>>(
    () => waFotoScanSummary?.matches ?? {},
    [waFotoScanSummary]
  );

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

  const getSentState = (p: Participant) => {
    if (waMode === 'h5') return isWaSent(p.statusWaH5);
    if (waMode === 'foto') return Boolean(waFotoSentMap[p.id]);
    return isWaSent(p.statusWa);
  };

  // Base list filtered by attendance / Drive-match scope (only applied in WA Foto mode)
  const scopedParticipants = useMemo(() => {
    if (waMode !== 'foto') return participants;
    if (fotoAttendanceFilter === 'ada_foto') {
      return participants.filter((p) => Boolean(driveMatches[p.id]));
    }
    if (fotoAttendanceFilter === 'hadir') {
      return participants.filter((p) => isCheckedIn(p.statusKehadiran));
    }
    if (fotoAttendanceFilter === 'selesai') {
      return participants.filter(
        (p) => isCheckedIn(p.statusKehadiran) && p.statusTindakan === 'Selesai'
      );
    }
    return participants;
  }, [participants, waMode, fotoAttendanceFilter, driveMatches]);

  const fotoAttendanceCounts = useMemo(() => {
    let adaFoto = 0;
    let hadir = 0;
    let selesai = 0;
    for (const p of participants) {
      if (driveMatches[p.id]) adaFoto++;
      if (isCheckedIn(p.statusKehadiran)) {
        hadir++;
        if (p.statusTindakan === 'Selesai') selesai++;
      }
    }
    return { adaFoto, hadir, selesai, semua: participants.length };
  }, [participants, driveMatches]);

  const participantsSortedForSelect = useMemo(
    () =>
      [...participants].sort((a, b) => {
        const diff = parseQueueNumber(a.noUrut) - parseQueueNumber(b.noUrut);
        return diff !== 0 ? diff : a.namaAnak.localeCompare(b.namaAnak);
      }),
    [participants]
  );

  const counts = useMemo(() => {
    let terkirim = 0;
    for (const p of scopedParticipants) {
      const sent =
        waMode === 'h5'
          ? isWaSent(p.statusWaH5)
          : waMode === 'foto'
            ? Boolean(waFotoSentMap[p.id])
            : isWaSent(p.statusWa);
      if (sent) terkirim++;
    }
    return {
      semua: scopedParticipants.length,
      terkirim,
      belum: scopedParticipants.length - terkirim,
    };
  }, [scopedParticipants, waMode, waFotoSentMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = scopedParticipants.filter((p) => {
      const sent =
        waMode === 'h5'
          ? isWaSent(p.statusWaH5)
          : waMode === 'foto'
            ? Boolean(waFotoSentMap[p.id])
            : isWaSent(p.statusWa);
      if (filter === 'terkirim' && !sent) return false;
      if (filter === 'belum' && sent) return false;

      if (waMode !== 'foto' && sessionFilter !== 'semua') {
        const s = participantSessionMap.get(p.id);
        if (!s || s.id !== sessionFilter) return false;
      }

      if (!q) return true;
      return (
        p.namaAnak.toLowerCase().includes(q) ||
        p.namaAyah.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.wa.toLowerCase().includes(q) ||
        formatQueueNumber(p.noUrut).includes(q)
      );
    });

    if (waMode === 'foto') {
      return [...list].sort((a, b) => {
        const diff = parseQueueNumber(a.noUrut) - parseQueueNumber(b.noUrut);
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      });
    }
    return list;
  }, [
    scopedParticipants,
    waMode,
    waFotoSentMap,
    search,
    filter,
    sessionFilter,
    participantSessionMap,
  ]);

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

  const handleSaveFotoUrl = async () => {
    const trimmed = draftFotoUrl.trim();
    if (!trimmed) {
      showToast({
        type: 'error',
        title: 'Link Google Drive kosong',
        message: 'Masukkan tautan folder Google Drive hasil foto photobooth terlebih dahulu.',
      });
      return;
    }
    if (!onSaveWaFotoUrl || savingFotoUrl) return;
    setSavingFotoUrl(true);
    try {
      const saved = await onSaveWaFotoUrl(trimmed);
      setDraftFotoUrl(saved);
      showToast({
        type: 'success',
        title: 'Link Google Drive tersimpan',
        message: 'Semua panitia sekarang akan menggunakan tautan folder foto terbaru ini.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menyimpan link Drive',
        message: err instanceof Error ? err.message : 'Periksa koneksi internet lalu coba lagi.',
      });
    } finally {
      setSavingFotoUrl(false);
    }
  };

  const handleCopyBroadcastFotoText = async () => {
    const safeUrl = draftFotoUrl.trim() || waFotoDriveUrl || DEFAULT_PHOTOBOOTH_DRIVE_URL;
    const igReelBlock = includeIgReelInWa
      ? `

🎬 *Cuplikan Video Dokumentasi Khitanan (Instagram):*
👉 ${DOCUMENTATION_IG_REEL_URL}`
      : '';
    const text = `Assalamu'alaikum warahmatullahi wabarakatuh.

Yth. Bapak/Ibu Wali Peserta *Khitan Massal 2026*,

Jazakumullahu khairan atas kehadiran dan partisipasi Bapak/Ibu beserta ananda dalam kegiatan *Khitan Massal 2026* di Pesantren Islam Internasional Al-Andalus Putri.

Doa kami, semoga ananda lekas pulih, senantiasa diberi kesehatan yang sempurna, serta tumbuh menjadi anak yang shalih dan berbakti kepada kedua orang tua. Aamiin.

📸 *Dokumentasi / Hasil Foto Photobooth:*
Berikut tautan Google Drive untuk melihat dan mengunduh foto kenang-kenangan ananda:
👉 ${safeUrl}${igReelBlock}

Silakan diunduh dan disimpan ke galeri HP Bapak/Ibu sebagai kenang-kenangan.

Wassalamu'alaikum warahmatullahi wabarakatuh.
*Panitia Khitan Massal 2026*
*Pesantren Islam Internasional Al-Andalus Putri & Pemdes Balekambang*`;

    try {
      await navigator.clipboard.writeText(text);
      showToast({
        type: 'success',
        title: 'Teks broadcast foto disalin',
        message: 'Siap ditempel ke grup WhatsApp atau pesan manual.',
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Gagal menyalin otomatis',
        message: 'Silakan salin link folder Drive secara manual.',
      });
    }
  };

  const handleConfirmResetWaFoto = async () => {
    if (!onResetAllWaFoto || resettingWaFoto) return;
    setResettingWaFoto(true);
    try {
      await onResetAllWaFoto();
      setResetFotoConfirmOpen(false);
      setFilter('semua');
      showToast({
        type: 'success',
        title: 'Status WA Foto direset',
        message: 'Seluruh status pengiriman link foto dikembalikan ke Belum Dikirim.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal mereset status WA Foto',
        message: err instanceof Error ? err.message : 'Periksa koneksi internet lalu coba lagi.',
      });
    } finally {
      setResettingWaFoto(false);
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

  const runDriveScan = useCallback(
    async (explicitToken?: string) => {
      const token = explicitToken ?? getDriveAccessToken();
      if (!token) {
        setDriveUser(null);
        setDriveScanError('Sesi Google Drive sudah berakhir. Silakan klik Masuk dengan Google lagi.');
        return;
      }
      const targetUrl = draftFotoUrl.trim() || waFotoDriveUrl || DEFAULT_PHOTOBOOTH_DRIVE_URL;
      setScanningDrive(true);
      setDriveScanError(null);
      try {
        const summary = await scanAndMatchPhotoboothDrive(token, targetUrl, participants);
        await onSaveWaFotoScan?.(summary);
        const matchCount = Object.keys(summary.matches).length;
        if (matchCount > 0) {
          setFotoAttendanceFilter('ada_foto');
        }
        if (summary.unmatchedEntries.length > 0 && matchCount === 0) {
          setShowUnmatchedDrive(true);
        }
        showToast({
          type: matchCount > 0 ? 'success' : 'info',
          title:
            matchCount > 0
              ? `${matchCount} peserta cocok ditemukan`
              : 'Belum ada nama yang cocok otomatis',
          message:
            summary.totalEntries === 0
              ? 'Folder Drive kosong atau belum ada file di dalamnya.'
              : `Memindai ${summary.totalEntries} item di Drive (${summary.unmatchedEntries.length} belum cocok).`,
        });
      } catch (err) {
        if (err instanceof DriveUnauthorizedError) {
          clearDriveAccessToken();
          setDriveUser(null);
          setDriveScanError(err.message);
        } else {
          setDriveScanError(
            err instanceof Error ? err.message : 'Gagal membaca isi folder Google Drive.'
          );
        }
      } finally {
        setScanningDrive(false);
      }
    },
    [draftFotoUrl, waFotoDriveUrl, participants, onSaveWaFotoScan, showToast]
  );

  const handleGoogleDriveSignIn = async () => {
    setDriveAuthLoading(true);
    setDriveAuthError(null);
    setDriveScanError(null);
    try {
      const { user, accessToken } = await signInWithGoogleDrive();
      setDriveUser(user);
      await runDriveScan(accessToken);
    } catch (err) {
      setDriveAuthError(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan Google. Pastikan pop-up diizinkan lalu coba lagi.'
      );
    } finally {
      setDriveAuthLoading(false);
    }
  };

  const handleGoogleDriveSignOut = async () => {
    try {
      await signOutGoogleDrive();
    } catch {
      clearDriveAccessToken();
    }
    setDriveUser(null);
    setDriveScanError(null);
  };

  const handleClearDriveScan = async () => {
    try {
      await onSaveWaFotoScan?.(null);
      setFotoAttendanceFilter('hadir');
      setShowUnmatchedDrive(false);
      showToast({
        type: 'info',
        title: 'Hasil scan Drive dibersihkan',
        message: 'Filter kembali menampilkan daftar peserta berdasarkan kehadiran.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal membersihkan hasil scan',
        message: err instanceof Error ? err.message : 'Coba lagi beberapa saat.',
      });
    }
  };

  const handleManualPairDriveEntry = async (entry: DriveEntry) => {
    const participantId = manualPickMap[entry.id];
    if (!participantId || !waFotoScanSummary) return;
    const nextMatches: Record<string, DrivePhotoMatch> = {
      ...waFotoScanSummary.matches,
      [participantId]: {
        participantId,
        itemId: entry.id,
        itemName: entry.name,
        itemUrl: entry.webViewLink,
        isFolder: entry.isFolder,
        parentPath: entry.parentPath,
        matchReason: 'manual',
        matchedCount: 1,
      },
    };
    const nextUnmatched = waFotoScanSummary.unmatchedEntries.filter((e) => e.id !== entry.id);
    const nextSummary: DriveScanSummary = {
      ...waFotoScanSummary,
      matches: nextMatches,
      unmatchedEntries: nextUnmatched,
    };
    setManualPickMap((prev) => {
      const next = { ...prev };
      delete next[entry.id];
      return next;
    });
    try {
      await onSaveWaFotoScan?.(nextSummary);
      const child = participants.find((p) => p.id === participantId);
      showToast({
        type: 'success',
        title: 'Foto berhasil dipasangkan',
        message: `"${entry.name}" dihubungkan ke ${child?.namaAnak || participantId}.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menyimpan pasangan foto',
        message: err instanceof Error ? err.message : 'Periksa koneksi lalu coba lagi.',
      });
    }
  };

  const handleUnpairMatch = async (participantId: string) => {
    if (!waFotoScanSummary) return;
    const removed = waFotoScanSummary.matches[participantId];
    if (!removed) return;
    const nextMatches = { ...waFotoScanSummary.matches };
    delete nextMatches[participantId];
    const alreadyInUnmatched = waFotoScanSummary.unmatchedEntries.some(
      (e) => e.id === removed.itemId
    );
    const nextUnmatched: DriveEntry[] = alreadyInUnmatched
      ? waFotoScanSummary.unmatchedEntries
      : [
          {
            id: removed.itemId,
            name: removed.itemName,
            mimeType: removed.isFolder
              ? 'application/vnd.google-apps.folder'
              : 'application/octet-stream',
            webViewLink: removed.itemUrl,
            isFolder: removed.isFolder,
            parentPath: removed.parentPath,
          },
          ...waFotoScanSummary.unmatchedEntries,
        ];
    try {
      await onSaveWaFotoScan?.({
        ...waFotoScanSummary,
        matches: nextMatches,
        unmatchedEntries: nextUnmatched,
      });
      showToast({
        type: 'info',
        title: 'Pasangan foto dilepas',
        message: `"${removed.itemName}" dipindahkan kembali ke daftar belum cocok.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal melepas pasangan foto',
        message: err instanceof Error ? err.message : 'Coba lagi beberapa saat.',
      });
    }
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

    const baseFotoUrl = draftFotoUrl.trim() || waFotoDriveUrl || DEFAULT_PHOTOBOOTH_DRIVE_URL;
    const matchedDriveItem = driveMatches[peserta.id];
    const activeFotoUrl =
      usePersonalDriveLink && matchedDriveItem?.itemUrl ? matchedDriveItem.itemUrl : baseFotoUrl;
    const assignedSession =
      participantSessionMap.get(peserta.id) ?? resolveParticipantSession(peserta, sessionConfig);
    const waUrl =
      waMode === 'h5'
        ? buildWhatsappH5Url(peserta, assignedSession)
        : waMode === 'foto'
          ? buildWhatsappFotoUrl(peserta, activeFotoUrl, includeIgReelInWa)
          : buildWhatsappUrl(peserta);

    const previousStatus = waMode === 'h5' ? peserta.statusWaH5 : peserta.statusWa;
    setSendingId(peserta.id);
    setResendTarget(null);

    // Open WhatsApp synchronously within click gesture so iOS Safari never blocks the tab
    openWhatsappTab(waUrl);
    if (waMode === 'h5') {
      onUpdateLocalParticipant(peserta.id, { statusWaH5: 'Terkirim' });
    } else if (waMode === 'awal') {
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
      } else if (waMode === 'foto') {
        await onSetWaFotoSent?.(peserta.id, true);
        showToast({
          type: 'success',
          title: 'Link foto ditandai terkirim',
          message: `Link photobooth untuk ananda ${peserta.namaAnak} tersimpan.`,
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
      } else if (waMode === 'foto') {
        onSetWaFotoSent?.(peserta.id, false).catch(() => {});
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
      {/* Mode Switcher: WA Kartu Awal vs WA Info Sesi vs WA Foto Photobooth */}
      <div className="inline-flex w-full rounded-2xl border border-[#CBE5DD] bg-white p-1.5 sm:w-auto">
        <div className="grid w-full grid-cols-1 gap-1.5 sm:w-auto sm:grid-cols-3">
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
          <button
            type="button"
            onClick={() => setWaMode('foto')}
            className={`flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              waMode === 'foto'
                ? 'bg-[#004D40] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Camera className={`h-4 w-4 shrink-0 ${waMode === 'foto' ? 'text-[#F2C200]' : ''}`} />
            <span>WA Foto Photobooth</span>
          </button>
        </div>
      </div>

      {/* Photobooth Google Drive Panel */}
      {waMode === 'foto' && (
        <section className="rounded-2xl border border-[#CBE5DD] bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECF8F5] text-[#004D40]">
                <Camera className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-[#004D40]">
                  Kirim Link Hasil Foto Photobooth (Google Drive)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Urut otomatis sesuai <strong>No. Urut</strong> kehadiran &amp; tersinkron antar HP panitia
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyBroadcastFotoText}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5" />
                Salin Teks Broadcast
              </button>

              {onResetAllWaFoto && (
                <button
                  type="button"
                  onClick={() => setResetFotoConfirmOpen(true)}
                  disabled={resettingWaFoto || Object.keys(waFotoSentMap).length === 0}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Status Kirim
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="url"
                value={draftFotoUrl}
                onChange={(e) => setDraftFotoUrl(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/..."
                aria-label="Tautan Folder Google Drive Foto Photobooth"
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs font-medium text-slate-900 focus:border-[#004D40] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#004D40]/15"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveFotoUrl}
                disabled={savingFotoUrl}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#004D40] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00382F] disabled:opacity-60 sm:flex-none whitespace-nowrap"
              >
                {savingFotoUrl ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5 text-[#F2C200]" />
                )}
                Simpan Link
              </button>

              <a
                href={draftFotoUrl.trim() || waFotoDriveUrl || DEFAULT_PHOTOBOOTH_DRIVE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 transition-colors hover:bg-emerald-100 sm:flex-none whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka Drive
              </a>
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#004D40]">
                  <FolderSearch className="h-4 w-4 shrink-0 text-[#004D40]" />
                  <span>Filter Otomatis Peserta yang Ada Fotonya di Drive</span>
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                  {driveUser
                    ? `Terhubung sebagai ${driveUser.email || driveUser.displayName || 'Akun Google'}. Klik Scan untuk mencocokkan nama folder/file foto dengan daftar peserta.`
                    : 'Hubungkan akun Google untuk membaca daftar nama folder/file di Drive ini (hanya nama & link, tidak mengubah file) agar hanya peserta yang ada fotonya yang dikirimi link.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {driveUser ? (
                  <>
                    <button
                      type="button"
                      onClick={() => runDriveScan()}
                      disabled={scanningDrive}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#004D40] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00382F] disabled:opacity-60 whitespace-nowrap"
                    >
                      {scanningDrive ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FolderSearch className="h-3.5 w-3.5 text-[#F2C200]" />
                      )}
                      {scanningDrive ? 'Memindai Drive...' : 'Scan & Cocokkan Drive'}
                    </button>
                    <button
                      type="button"
                      onClick={handleGoogleDriveSignOut}
                      disabled={scanningDrive}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Keluar Google
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleGoogleDriveSignIn}
                    disabled={driveAuthLoading}
                    className="gsi-material-button"
                  >
                    <span className="gsi-material-button-content-wrapper">
                      <span className="gsi-material-button-icon">
                        <svg
                          version="1.1"
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 48 48"
                          style={{ display: 'block' }}
                        >
                          <path
                            fill="#EA4335"
                            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                          />
                          <path
                            fill="#4285F4"
                            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                          />
                          <path
                            fill="#34A853"
                            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                          />
                        </svg>
                      </span>
                      <span className="gsi-material-button-contents">
                        {driveAuthLoading ? 'Menghubungkan...' : 'Sign in with Google'}
                      </span>
                    </span>
                  </button>
                )}
              </div>
            </div>

            {(driveAuthError || driveScanError) && (
              <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-800">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                <span>{driveAuthError || driveScanError}</span>
              </div>
            )}

            {waFotoScanSummary && (
              <div className="mt-3 space-y-2.5 border-t border-slate-200/80 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-slate-700">
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 font-mono font-bold text-[#004D40] tabular-nums">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {fotoAttendanceCounts.adaFoto} peserta ada foto
                    </span>
                    <span className="text-[11px] text-slate-500">
                      dari {waFotoScanSummary.totalEntries} item di Drive
                      {waFotoScanSummary.scannedAt
                        ? ` · terakhir discan ${new Intl.DateTimeFormat('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          }).format(new Date(waFotoScanSummary.scannedAt))}`
                        : ''}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={usePersonalDriveLink}
                        onChange={(e) => setUsePersonalDriveLink(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-[#004D40] focus:ring-[#004D40]"
                      />
                      Kirim link folder/file khusus per anak (jika cocok)
                    </label>
                    <button
                      type="button"
                      onClick={handleClearDriveScan}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200"
                    >
                      <Trash2 className="h-3 w-3" />
                      Hapus Hasil Scan
                    </button>
                  </div>
                </div>

                {waFotoScanSummary.unmatchedEntries.length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-amber-200 bg-amber-50/60">
                    <button
                      type="button"
                      onClick={() => setShowUnmatchedDrive((v) => !v)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-bold text-amber-950 hover:bg-amber-100/60"
                    >
                      <span>
                        Nama di Drive Belum Cocok Otomatis (
                        <span className="font-mono tabular-nums">
                          {waFotoScanSummary.unmatchedEntries.length}
                        </span>
                        )
                      </span>
                      {showUnmatchedDrive ? (
                        <ChevronUp className="h-4 w-4 shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0" />
                      )}
                    </button>

                    {showUnmatchedDrive && (
                      <div className="max-h-64 divide-y divide-amber-200/70 overflow-y-auto border-t border-amber-200 bg-white">
                        {waFotoScanSummary.unmatchedEntries.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              {entry.isFolder ? (
                                <Folder className="h-4 w-4 shrink-0 text-amber-600" />
                              ) : (
                                <FileImage className="h-4 w-4 shrink-0 text-slate-500" />
                              )}
                              <div className="min-w-0">
                                <a
                                  href={entry.webViewLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block truncate text-xs font-semibold text-slate-800 hover:text-[#004D40] hover:underline"
                                >
                                  {entry.name}
                                </a>
                                {entry.parentPath && (
                                  <p className="truncate text-[10px] text-slate-400">
                                    {entry.parentPath}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <select
                                value={manualPickMap[entry.id] ?? ''}
                                onChange={(e) =>
                                  setManualPickMap((prev) => ({
                                    ...prev,
                                    [entry.id]: e.target.value,
                                  }))
                                }
                                aria-label={`Pilih peserta untuk ${entry.name}`}
                                className="min-h-[34px] max-w-[200px] rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-800 focus:border-[#004D40] focus:outline-none"
                              >
                                <option value="">Pilih peserta...</option>
                                {participantsSortedForSelect.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {getQueueMatchHint(p)} — {p.namaAnak}
                                    {driveMatches[p.id] ? ' (sudah cocok)' : ''}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!manualPickMap[entry.id]}
                                onClick={() => handleManualPairDriveEntry(entry)}
                                className="min-h-[34px] rounded-lg bg-[#004D40] px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-[#00382F] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                              >
                                Cocokkan
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-col gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={includeIgReelInWa}
                onChange={(e) => setIncludeIgReelInWa(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[#004D40] focus:ring-[#004D40]"
              />
              <span>Sertakan link cuplikan video dokumentasi (Instagram Reel) di pesan WA Foto</span>
            </label>

            <InstagramReelCard compact />
          </div>

          <p className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-950">
            <strong>Penting:</strong> Pastikan akses berbagi folder Google Drive sudah diatur ke{' '}
            <strong>&ldquo;Siapa saja yang memiliki link dapat melihat&rdquo;</strong> agar wali
            peserta bisa langsung membuka &amp; mengunduh foto tanpa diminta izin akses.
          </p>
        </section>
      )}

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

        {waMode === 'foto' ? (
          <div className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 pt-2.5">
            <span className="shrink-0 text-[11px] font-bold text-slate-400 uppercase">Target:</span>
            {(
              [
                { key: 'ada_foto', label: 'Ada Fotonya', count: fotoAttendanceCounts.adaFoto },
                { key: 'hadir', label: 'Sudah Hadir', count: fotoAttendanceCounts.hadir },
                { key: 'selesai', label: 'Selesai Khitan', count: fotoAttendanceCounts.selesai },
                { key: 'semua', label: 'Semua Terdaftar', count: fotoAttendanceCounts.semua },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFotoAttendanceFilter(opt.key)}
                className={`min-h-[32px] shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  fotoAttendanceFilter === opt.key
                    ? 'bg-[#004D40] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {opt.label} ({opt.count})
              </button>
            ))}
          </div>
        ) : (
          /* Filter by Session 1–2 */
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
        )}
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
          <p className="mt-3 text-base font-bold text-slate-800">
            {waMode === 'foto' && fotoAttendanceFilter === 'ada_foto' && !waFotoScanSummary
              ? 'Belum ada hasil scan Google Drive'
              : 'Tidak ada peserta ditemukan'}
          </p>
          {waMode === 'foto' && fotoAttendanceFilter === 'ada_foto' && !waFotoScanSummary && (
            <p className="mt-1 text-xs text-slate-500">
              Klik <strong>Sign in with Google</strong> lalu{' '}
              <strong>Scan &amp; Cocokkan Drive</strong> di atas untuk memfilter peserta yang punya
              foto.
            </p>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-500">
                    {waMode === 'foto' && <th className="px-4 py-3.5">No. Urut</th>}
                    <th className="px-4 py-3.5">ID</th>
                    <th className="px-4 py-3.5">Nama Anak</th>
                    <th className="px-4 py-3.5">Nama Ayah / Wali</th>
                    <th className="px-4 py-3.5">No. WhatsApp</th>
                    {waMode === 'foto' && waFotoScanSummary && (
                      <th className="px-4 py-3.5">Foto di Drive</th>
                    )}
                    {waMode !== 'foto' && <th className="px-4 py-3.5">Jadwal Sesi</th>}
                    <th className="px-4 py-3.5">
                      {waMode === 'h5'
                        ? 'Status WA Sesi'
                        : waMode === 'foto'
                          ? 'Status WA Foto'
                          : 'Status WA Awal'}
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
                    const driveMatch = driveMatches[peserta.id];

                    return (
                      <tr key={peserta.id} className="transition-colors hover:bg-slate-50/80">
                        {waMode === 'foto' && (
                          <td className="px-4 py-3.5 font-mono text-xs font-extrabold text-[#004D40] tabular-nums whitespace-nowrap">
                            {formatQueueNumber(peserta.noUrut)}
                          </td>
                        )}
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
                        {waMode === 'foto' && waFotoScanSummary && (
                          <td className="px-4 py-3.5">
                            {driveMatch ? (
                              <div className="inline-flex max-w-[240px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-[#004D40]">
                                {driveMatch.isFolder ? (
                                  <Folder className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                                ) : (
                                  <FileImage className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                                )}
                                <a
                                  href={driveMatch.itemUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`${driveMatch.itemName} (${formatMatchBadgeLabel(driveMatch)})`}
                                  className="truncate hover:underline"
                                >
                                  {driveMatch.itemName}
                                </a>
                                {driveMatch.matchedCount > 1 && (
                                  <span className="shrink-0 font-mono text-[10px] text-emerald-800">
                                    +{driveMatch.matchedCount - 1}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleUnpairMatch(peserta.id)}
                                  title="Lepas pasangan foto ini"
                                  aria-label={`Lepas pasangan foto ${peserta.namaAnak}`}
                                  className="ml-0.5 shrink-0 rounded p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-700"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] font-medium text-slate-400">
                                Belum cocok
                              </span>
                            )}
                          </td>
                        )}
                        {waMode !== 'foto' && (
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#CBE5DD] bg-[#ECF8F5] px-2 py-0.5 text-[11px] font-bold text-[#004D40]">
                              {session.nama}
                              <span className="font-normal text-slate-600">· {session.jam}</span>
                            </span>
                          </td>
                        )}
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
                                : waMode === 'foto'
                                  ? sent
                                    ? 'Kirim Ulang Foto'
                                    : 'Kirim Link Foto'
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
              const driveMatch = driveMatches[peserta.id];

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
                        {waMode === 'foto' && formatQueueNumber(peserta.noUrut) !== '-' && (
                          <>
                            <span className="font-mono font-extrabold text-[#004D40] tabular-nums">
                              No. {formatQueueNumber(peserta.noUrut)}
                            </span>
                            <span aria-hidden="true"> · </span>
                          </>
                        )}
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

                  <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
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
                    {waMode === 'foto' && waFotoScanSummary && (
                      <div className="pt-1">
                        {driveMatch ? (
                          <div className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-[#004D40]">
                            {driveMatch.isFolder ? (
                              <Folder className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                            ) : (
                              <FileImage className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                            )}
                            <a
                              href={driveMatch.itemUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="truncate hover:underline"
                            >
                              {driveMatch.itemName}
                            </a>
                            <span className="shrink-0 rounded bg-white/80 px-1 py-0.5 text-[10px] font-bold text-emerald-800">
                              {formatMatchBadgeLabel(driveMatch)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUnpairMatch(peserta.id)}
                              aria-label={`Lepas pasangan foto ${peserta.namaAnak}`}
                              className="ml-0.5 shrink-0 rounded p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-700"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            Drive: belum cocok dengan folder/file foto
                          </span>
                        )}
                      </div>
                    )}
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
                        : waMode === 'foto'
                          ? sent
                            ? 'Ulang Foto'
                            : 'Kirim Foto'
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
            : waMode === 'foto'
              ? 'Kirim Ulang Link Foto Photobooth?'
              : 'Kirim Ulang Konfirmasi WhatsApp?'
        }
        description={
          resendTarget
            ? waMode === 'h5'
              ? `Pesan jadwal sesi untuk ananda ${resendTarget.namaAnak} (${resendTarget.id}) sebelumnya sudah berstatus Terkirim. Apakah Anda ingin mengirim ulang?`
              : waMode === 'foto'
                ? `Link foto photobooth untuk ananda ${resendTarget.namaAnak} (${resendTarget.id}) sebelumnya sudah berstatus Terkirim. Apakah Anda ingin mengirim ulang?`
                : `Pesan konfirmasi untuk ananda ${resendTarget.namaAnak} (${resendTarget.id}) sebelumnya sudah berstatus Terkirim. Apakah Anda ingin mengirim ulang?`
            : ''
        }
        confirmLabel={
          waMode === 'h5'
            ? 'Ya, Kirim Ulang Info Sesi'
            : waMode === 'foto'
              ? 'Ya, Kirim Ulang Link Foto'
              : 'Ya, Kirim Ulang WA'
        }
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

      {/* Confirmation Modal for Bulk Reset of WA Foto Status */}
      <ConfirmModal
        open={resetFotoConfirmOpen}
        title="Reset Semua Status WA Foto Photobooth?"
        description="Seluruh tanda terkirim untuk link foto photobooth akan dikembalikan ke Belum Dikirim."
        confirmLabel="Ya, Reset Status Kirim"
        variant="danger"
        loading={resettingWaFoto}
        onCancel={() => setResetFotoConfirmOpen(false)}
        onConfirm={handleConfirmResetWaFoto}
      />
    </div>
  );
}
