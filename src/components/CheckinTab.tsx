import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Printer,
  QrCode,
  Search,
  User,
  X,
} from 'lucide-react';
import { checkinParticipant } from '../api/dataService';
import type { Participant, SessionConfigItem } from '../types';
import { playScanBeep } from '../utils/audio';
import {
  DEFAULT_SESSION_CONFIG,
  checkMedicalWarnings,
  extractParticipantIdFromQr,
  formatQueueNumber,
  formatUsia,
  getSessionStartMinutes,
  isCheckedIn,
  resolveParticipantSession,
} from '../utils/helpers';
import { ConfirmModal } from './ConfirmModal';
import { ConsentPrintModal } from './ConsentPrintModal';
import { useToast } from './ToastProvider';

interface CheckinTabProps {
  participants: Participant[];
  sessionConfig?: SessionConfigItem[];
  onUpdateLocalParticipant: (id: string, patch: Partial<Participant>) => void;
  onRefreshAll: () => Promise<void>;
}

type InputMode = 'qr' | 'search';

interface QueueModalState {
  participant: Participant;
  noUrut: string;
  jamDatang: string;
  alreadyCheckedIn: boolean;
}

export function CheckinTab({
  participants,
  sessionConfig = DEFAULT_SESSION_CONFIG,
  onUpdateLocalParticipant,
  onRefreshAll,
}: CheckinTabProps) {
  const { showToast } = useToast();
  const [inputMode, setInputMode] = useState<InputMode>('qr');

  // QR Scanner state
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const stopPromiseRef = useRef<Promise<void>>(Promise.resolve());
  const participantsRef = useRef<Participant[]>(participants);
  const startSeqRef = useRef(0);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [userPausedCamera, setUserPausedCamera] = useState(false);
  const [availableCameras, setAvailableCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [activeCameraId, setActiveCameraId] = useState<string>('');
  const lastScannedRef = useRef<string>('');

  useEffect(() => {
    participantsRef.current = participants;
  }, [participants]);

  // Autocomplete search state
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  // Selected participant & check-in state
  const scannerSectionRef = useRef<HTMLElement | null>(null);
  const verificationSectionRef = useRef<HTMLElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [confirmCheckinOpen, setConfirmCheckinOpen] = useState(false);
  const [queueModal, setQueueModal] = useState<QueueModalState | null>(null);
  const [printParticipant, setPrintParticipant] = useState<Participant | null>(null);

  const selectedParticipant = useMemo(
    () => (selectedId ? participants.find((p) => p.id === selectedId) ?? null : null),
    [participants, selectedId]
  );

  useEffect(() => {
    if (!selectedId) return;
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.requestAnimationFrame(() => {
        verificationSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    }
  }, [selectedId]);

  const selectedMedical = useMemo(
    () => (selectedParticipant ? checkMedicalWarnings(selectedParticipant) : null),
    [selectedParticipant]
  );

  const selectedSession = useMemo(
    () =>
      selectedParticipant
        ? resolveParticipantSession(selectedParticipant, sessionConfig)
        : null,
    [selectedParticipant, sessionConfig]
  );

  const isArrivingEarlyForSession = useMemo(() => {
    if (!selectedSession) return false;
    const startMinutes = getSessionStartMinutes(selectedSession);
    if (startMinutes === null) return false;
    const wibParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const wibHour = parseInt(wibParts.find((part) => part.type === 'hour')?.value ?? '', 10);
    const wibMinute = parseInt(wibParts.find((part) => part.type === 'minute')?.value ?? '', 10);
    if (!Number.isFinite(wibHour) || !Number.isFinite(wibMinute)) return false;
    return wibHour * 60 + wibMinute < startMinutes;
  }, [selectedSession]);

  const autocompleteResults = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (trimmed.length < 3) return [];
    return participants
      .filter(
        (p) =>
          p.namaAnak.toLowerCase().includes(trimmed) ||
          p.namaAyah.toLowerCase().includes(trimmed) ||
          p.id.toLowerCase().includes(trimmed)
      )
      .slice(0, 10);
  }, [participants, query]);

  const stopScanner = useCallback(async () => {
    startSeqRef.current += 1;
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) {
      setCameraActive(false);
      setCameraStarting(false);
      return;
    }

    const cleanupTask = (async () => {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // Ignore cleanup errors when camera is already stopped
      } finally {
        setCameraActive(false);
        setCameraStarting(false);
      }
    })();

    stopPromiseRef.current = cleanupTask;
    await cleanupTask;
  }, []);

  const handleQrDecoded = useCallback(
    (decodedText: string) => {
      const extractedId = extractParticipantIdFromQr(decodedText);
      if (!extractedId || extractedId === lastScannedRef.current) return;
      lastScannedRef.current = extractedId;

      const found = participantsRef.current.find(
        (p) => p.id.trim().toUpperCase() === extractedId.toUpperCase()
      );

      if (found) {
        playScanBeep();
        setSelectedId(found.id);
        stopScanner();
        showToast({
          type: 'success',
          title: 'QR Peserta Terbaca',
          message: `${found.namaAnak} (${found.id}) ditemukan. Silakan verifikasi data.`,
        });
      } else {
        showToast({
          type: 'error',
          title: 'Peserta tidak ditemukan',
          message: `Kode "${extractedId}" tidak terdaftar dalam daftar peserta.`,
        });
        window.setTimeout(() => {
          lastScannedRef.current = '';
        }, 2200);
      }
    },
    [showToast, stopScanner]
  );

  const startScanner = useCallback(
    async (preferredCameraId?: string) => {
      if (scannerRef.current?.isScanning) return;
      const mySeq = ++startSeqRef.current;
      setCameraError(null);
      setCameraStarting(true);
      lastScannedRef.current = '';

      try {
        // Wait for any previous camera hardware stream to finish releasing
        await stopPromiseRef.current;
        if (startSeqRef.current !== mySeq) return;

        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
          throw new Error(
            window.isSecureContext
              ? 'Browser ini tidak mendukung akses kamera.'
              : 'Akses kamera memerlukan koneksi aman (HTTPS).'
          );
        }

        // Wait one paint frame so #qr-reader-container is visibly laid out with non-zero width
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
        if (startSeqRef.current !== mySeq) return;

        const containerEl = document.getElementById('qr-reader-container');
        if (!containerEl) return;

        const scanConfig = {
          fps: 12,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
            const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
            const size = Math.max(170, Math.min(260, Math.floor(minEdge * 0.74)));
            return { width: size, height: size };
          },
        };

        const html5QrCode = new Html5Qrcode('qr-reader-container');
        scannerRef.current = html5QrCode;

        const onSuccess = (decodedText: string) => handleQrDecoded(decodedText);
        const onFrameMiss = () => {
          // Continuous scan frame miss — ignore
        };

        // Enumerate cameras (works for both laptop webcams and phone rear/front cameras)
        let cameras: Array<{ id: string; label: string }> = [];
        try {
          const detected = await Html5Qrcode.getCameras();
          cameras = detected.map((cam, idx) => ({
            id: cam.id,
            label: cam.label?.trim() || `Kamera ${idx + 1}`,
          }));
          if (startSeqRef.current === mySeq && cameras.length > 0) {
            setAvailableCameras(cameras);
          }
        } catch {
          // Permission may not have been granted yet; fallback to facingMode constraints below
        }

        if (startSeqRef.current !== mySeq) return;

        const startWithTarget = async (
          target: string | { facingMode: 'environment' | 'user' }
        ) => {
          await html5QrCode.start(target, scanConfig, onSuccess, onFrameMiss);
        };

        let startedCameraId = '';

        if (cameras.length > 0) {
          const explicitCam = preferredCameraId
            ? cameras.find((c) => c.id === preferredCameraId)
            : undefined;
          const rearCam = cameras.find((c) =>
            /back|rear|environment|belakang/i.test(c.label)
          );
          const primaryCam = explicitCam ?? rearCam ?? cameras[0];

          try {
            await startWithTarget(primaryCam.id);
            startedCameraId = primaryCam.id;
          } catch (primaryErr) {
            const primaryMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
            if (/NotAllowedError|Permission/i.test(primaryMsg)) {
              throw primaryErr;
            }
            const fallbackCam = cameras.find((c) => c.id !== primaryCam.id);
            if (fallbackCam) {
              await startWithTarget(fallbackCam.id);
              startedCameraId = fallbackCam.id;
            } else {
              await startWithTarget({ facingMode: 'user' });
            }
          }
        } else {
          // Fallback when camera list isn't populated prior to permission prompt:
          // Try rear camera first (HP), then automatically fall back to front/webcam (Laptop)
          try {
            await startWithTarget({ facingMode: 'environment' });
          } catch (envErr) {
            const envMsg = envErr instanceof Error ? envErr.message : String(envErr);
            if (/NotAllowedError|Permission/i.test(envMsg)) {
              throw envErr;
            }
            await startWithTarget({ facingMode: 'user' });
          }

          // After permission is granted, refresh camera list so multi-camera selector appears
          Html5Qrcode.getCameras()
            .then((detected) => {
              if (startSeqRef.current === mySeq && detected.length > 0) {
                setAvailableCameras(
                  detected.map((cam, idx) => ({
                    id: cam.id,
                    label: cam.label?.trim() || `Kamera ${idx + 1}`,
                  }))
                );
              }
            })
            .catch(() => {});
        }

        // If unmounted or stopped while camera was still initializing, release stream immediately
        if (startSeqRef.current !== mySeq) {
          try {
            if (html5QrCode.isScanning) await html5QrCode.stop();
            html5QrCode.clear();
          } catch {
            // ignore
          }
          return;
        }

        if (startedCameraId) {
          setActiveCameraId(startedCameraId);
        }
        setCameraActive(true);
      } catch (err) {
        if (startSeqRef.current !== mySeq) return;
        const rawMsg = err instanceof Error ? err.message : String(err);
        let friendlyMsg =
          'Kamera tidak dapat dibuka. Pastikan webcam/kamera aktif dan tidak dipakai aplikasi lain, atau gunakan Pencarian Nama.';

        if (/NotAllowedError|Permission/i.test(rawMsg)) {
          friendlyMsg =
            'Izin kamera ditolak oleh browser. Klik ikon gembok/kamera di samping alamat web (URL) lalu pilih Izinkan (Allow), kemudian tekan Aktifkan Kamera QR.';
        } else if (/NotFoundError|DevicesNotFound/i.test(rawMsg)) {
          friendlyMsg =
            'Tidak ada kamera/webcam yang terdeteksi di perangkat ini. Anda tetap bisa menggunakan tab Pencarian Nama.';
        } else if (/NotReadableError|TrackStartError/i.test(rawMsg)) {
          friendlyMsg =
            'Kamera sedang dipakai oleh aplikasi atau tab lain (misalnya Zoom/Meet). Tutup aplikasi tersebut lalu tekan Aktifkan Kamera QR.';
        } else if (/HTTPS/i.test(rawMsg)) {
          friendlyMsg = rawMsg;
        }

        setCameraError(friendlyMsg);
        scannerRef.current = null;
        setCameraActive(false);
      } finally {
        if (startSeqRef.current === mySeq) {
          setCameraStarting(false);
        }
      }
    },
    [handleQrDecoded]
  );

  // Auto-activate camera whenever officer is in QR mode with no participant currently being verified
  useEffect(() => {
    if (inputMode === 'qr' && !selectedId && !userPausedCamera) {
      startScanner(selectedCameraId || undefined);
    } else {
      stopScanner();
    }
    return () => {
      stopScanner();
    };
  }, [inputMode, selectedId, userPausedCamera, selectedCameraId, startScanner, stopScanner]);

  const handleManualEnableCamera = () => {
    setUserPausedCamera(false);
    setCameraError(null);
    if (inputMode === 'qr' && !selectedId) {
      startScanner(selectedCameraId || undefined);
    }
  };

  const handleManualDisableCamera = () => {
    setUserPausedCamera(true);
    stopScanner();
  };

  const handleSelectFromSearch = (peserta: Participant) => {
    setSelectedId(peserta.id);
    setQuery(peserta.namaAnak);
    setDropdownOpen(false);
  };

  const executeCheckin = async () => {
    if (!selectedParticipant || checkingIn) return;
    setCheckingIn(true);
    try {
      const result = await checkinParticipant(selectedParticipant.id);
      const updatedPatch: Partial<Participant> = {
        statusKehadiran: 'Hadir',
        noUrut: result.noUrut || selectedParticipant.noUrut,
        jamDatang: result.jamDatang || selectedParticipant.jamDatang,
      };
      onUpdateLocalParticipant(selectedParticipant.id, updatedPatch);

      setConfirmCheckinOpen(false);
      setQueueModal({
        participant: { ...selectedParticipant, ...updatedPatch },
        noUrut: result.noUrut || selectedParticipant.noUrut,
        jamDatang: result.jamDatang || selectedParticipant.jamDatang,
        alreadyCheckedIn: result.alreadyCheckedIn,
      });

      showToast({
        type: result.alreadyCheckedIn ? 'info' : 'success',
        title: result.alreadyCheckedIn
          ? 'Peserta sudah tercatat hadir sebelumnya'
          : `Check-in berhasil — No. Urut ${formatQueueNumber(result.noUrut)}`,
        message: `Ananda ${selectedParticipant.namaAnak} telah terdaftar di antrean Hari H.`,
      });

      // Refresh background list quietly so all counters stay accurate
      onRefreshAll().catch(() => {});
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal melakukan check-in',
        message: err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi server.',
      });
    } finally {
      setCheckingIn(false);
    }
  };

  const resetForNextParticipant = () => {
    setQueueModal(null);
    setSelectedId(null);
    setQuery('');
    lastScannedRef.current = '';
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.requestAnimationFrame(() => {
        scannerSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    }
  };

  const alreadyPresent = selectedParticipant ? isCheckedIn(selectedParticipant.statusKehadiran) : false;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left Column: Input Method (QR Scanner / Name Search) — Hidden on mobile while verifying a scanned participant */}
      <section
        ref={scannerSectionRef}
        className={`scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-5 ${
          selectedParticipant ? 'hidden lg:block' : ''
        }`}
      >
        <h2 className="text-base font-bold text-slate-900">Identifikasi Peserta</h2>

        {/* 2-Mode Switcher */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setUserPausedCamera(false);
              setInputMode('qr');
            }}
            className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              inputMode === 'qr'
                ? 'bg-white text-[#0F5132] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <QrCode className="h-4 w-4" />
            Scanner QR Kamera
          </button>
          <button
            type="button"
            onClick={() => setInputMode('search')}
            className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              inputMode === 'search'
                ? 'bg-white text-[#0F5132] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Search className="h-4 w-4" />
            Pencarian Nama
          </button>
        </div>

        {/* Mode 1: QR Scanner */}
        {inputMode === 'qr' && (
          <div className="mt-4 space-y-3">
            <div className="relative min-h-[260px] overflow-hidden rounded-xl border border-slate-200 bg-slate-950/95">
              {/* Keep container laid out with real width whenever starting or active so html5-qrcode measures >0px */}
              <div
                id="qr-reader-container"
                className={`w-full ${cameraActive || cameraStarting ? 'min-h-[260px]' : 'h-0 overflow-hidden'}`}
              />
              {!cameraActive && !cameraStarting && (
                <div className="flex min-h-[260px] flex-col items-center justify-center bg-slate-50 px-5 py-8 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-[#0F5132]">
                    <Camera className="h-7 w-7" />
                  </div>
                  <p className="mt-3 text-sm font-bold text-slate-800">Kamera belum aktif</p>
                </div>
              )}
            </div>

            {availableCameras.length > 1 && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="qr-camera-select"
                  className="shrink-0 text-xs font-semibold text-slate-600"
                >
                  Pilih Kamera:
                </label>
                <select
                  id="qr-camera-select"
                  value={selectedCameraId || activeCameraId || availableCameras[0]?.id || ''}
                  onChange={(e) => {
                    setUserPausedCamera(false);
                    setSelectedCameraId(e.target.value);
                  }}
                  className="min-h-[38px] w-full truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#0F5132] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15"
                >
                  {availableCameras.map((cam) => (
                    <option key={cam.id} value={cam.id}>
                      {cam.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {cameraError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                {cameraError}
              </div>
            )}

            <div className="flex gap-2">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={handleManualEnableCamera}
                  disabled={cameraStarting}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F5132] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#064E3B] disabled:opacity-60"
                >
                  {cameraStarting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Membuka Kamera Otomatis...
                    </>
                  ) : (
                    <>
                      <Camera className="h-4 w-4" />
                      Aktifkan Kamera QR
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleManualDisableCamera}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <CameraOff className="h-4 w-4" />
                  Matikan Kamera Sementara
                </button>
              )}
            </div>
          </div>
        )}

        {/* Mode 2: Autocomplete Name Search (min 3 chars) */}
        {inputMode === 'search' && (
          <div className="mt-4">
            <label htmlFor="checkin-name-search" className="block text-xs font-semibold text-slate-700">
              Ketik Nama Anak, Nama Ayah, atau ID (minimal 3 huruf)
            </label>
            <div className="relative mt-2">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="checkin-name-search"
                type="text"
                value={query}
                onFocus={() => setDropdownOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setDropdownOpen(true);
                }}
                placeholder="Contoh: Ahmad, Budi, atau KHT-001"
                className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-10 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F5132] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setDropdownOpen(false);
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {query.trim().length > 0 && query.trim().length < 3 && (
              <p className="mt-2 text-xs text-slate-500">
                Ketik minimal {3 - query.trim().length} huruf lagi untuk menampilkan hasil...
              </p>
            )}

            {dropdownOpen && query.trim().length >= 3 && (
              <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm">
                {autocompleteResults.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-500">
                    Tidak ditemukan peserta dengan kata kunci "{query.trim()}".
                  </p>
                ) : (
                  autocompleteResults.map((item) => {
                    const hadir = isCheckedIn(item.statusKehadiran);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectFromSearch(item)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-emerald-50/50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {item.namaAnak}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            <span className="font-mono font-semibold text-[#064E3B] tabular-nums">
                              {item.id}
                            </span>
                            <span> · Ayah: {item.namaAyah || '-'}</span>
                          </p>
                        </div>
                        {hadir ? (
                          <span className="shrink-0 font-mono text-xs font-bold text-[#0F5132] tabular-nums">
                            Hadir #{formatQueueNumber(item.noUrut)}
                          </span>
                        ) : (
                          <span className="shrink-0 text-xs font-medium text-slate-400">
                            Pilih
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Right Column: Participant Verification Card — Appears immediately at top on mobile once scanned/selected */}
      <section
        ref={verificationSectionRef}
        className={`scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-7 ${
          !selectedParticipant ? 'hidden lg:block' : ''
        }`}
      >
        {!selectedParticipant ? (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <User className="h-7 w-7" />
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-700">
              Scan QR atau pilih nama peserta
            </h3>
          </div>
        ) : (
          <div className="space-y-3.5 sm:space-y-5">
            {/* Header Row */}
            <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-slate-100 pb-3 sm:gap-3 sm:pb-4">
              <div className="min-w-0">
                <h3 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                  {selectedParticipant.namaAnak}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 sm:mt-1">
                  <span className="font-mono font-bold text-[#064E3B] tabular-nums">
                    {selectedParticipant.id}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{selectedParticipant.sumber}</span>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPrintParticipant(selectedParticipant)}
                  title="Cetak Form Persetujuan RS Nur Hidayah"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#CBE5DD] bg-[#F2F9F5] px-3 py-1.5 text-xs font-bold text-[#004D40] transition-colors hover:bg-[#E1F3EE]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Cetak Form
                </button>
                <button
                  type="button"
                  onClick={resetForNextParticipant}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Scan Lagi
                </button>
              </div>
            </div>

            {/* MANDATORY RED MEDICAL WARNING BANNER */}
            {selectedMedical?.hasWarning && (
              <div
                role="alert"
                className="rounded-2xl border-2 border-red-600 bg-red-50 p-3.5 text-red-950 shadow-xs sm:p-4"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-extrabold tracking-wide text-red-800 uppercase">
                      Peringatan Medis Khusus — Wajib Infokan ke Tim Dokter
                    </h4>
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {selectedMedical.items.map((item) => (
                        <li key={item.label} className="leading-snug">
                          <span className="font-bold text-red-900">{item.label}: </span>
                          <span className="font-semibold text-red-800">{item.value}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {/* Already Checked In Banner */}
            {alreadyPresent && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <div className="flex items-center gap-2.5 text-sm font-bold text-[#064E3B]">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-[#0F5132]" />
                  <span>
                    Peserta Sudah Check-in — No. Urut:{' '}
                    <span className="font-mono text-base tabular-nums">
                      {formatQueueNumber(selectedParticipant.noUrut)}
                    </span>
                    {selectedParticipant.jamDatang ? ` (${selectedParticipant.jamDatang})` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setQueueModal({
                      participant: selectedParticipant,
                      noUrut: selectedParticipant.noUrut,
                      jamDatang: selectedParticipant.jamDatang,
                      alreadyCheckedIn: true,
                    })
                  }
                  className="text-xs font-bold text-[#0F5132] underline underline-offset-2 hover:text-[#064E3B]"
                >
                  Tampilkan Nomor Besar
                </button>
              </div>
            )}

            {/* Informational Session & Early-Arrival Note (Non-blocking — Always Allow Check-in) */}
            {selectedSession && !alreadyPresent && (
              <div
                className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs leading-relaxed ${
                  isArrivingEarlyForSession
                    ? 'border-amber-200 bg-amber-50 text-amber-950'
                    : 'border-[#CBE5DD] bg-[#ECF8F5] text-[#004D40]'
                }`}
              >
                <CalendarClock
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    isArrivingEarlyForSession ? 'text-[#D97706]' : 'text-[#004D40]'
                  }`}
                />
                <div>
                  <span className="font-extrabold">
                    Jadwal: {selectedSession.nama} ({selectedSession.jam})
                  </span>
                  {isArrivingEarlyForSession && (
                    <span>
                      {' '}
                      — Peserta datang lebih awal dari jadwal sesinya; tetap boleh langsung
                      check-in &amp; diproses antreannya.
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Verification Details Grid */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-3 sm:gap-4 sm:p-4">
              <div>
                <p className="text-xs font-medium text-slate-500">ID Peserta</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-[#064E3B] tabular-nums">
                  {selectedParticipant.id}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Usia Anak</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {formatUsia(selectedParticipant.usia)}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-xs font-medium text-slate-500">Nama Ayah / Wali</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {selectedParticipant.namaAyah || '-'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Berat Badan (BB)</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {selectedParticipant.beratBadan
                    ? `${selectedParticipant.beratBadan}${/kg/i.test(selectedParticipant.beratBadan) ? '' : ' kg'}`
                    : '-'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Tinggi Badan (TB)</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {selectedParticipant.tinggiBadan
                    ? `${selectedParticipant.tinggiBadan}${/cm/i.test(selectedParticipant.tinggiBadan) ? '' : ' cm'}`
                    : '-'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Jadwal Sesi</p>
                <p className="mt-0.5 text-sm font-bold text-[#004D40]">
                  {selectedSession ? `${selectedSession.nama} (${selectedSession.jam})` : '-'}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <p className="text-xs font-medium text-slate-500">Alamat</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-700 sm:line-clamp-none sm:text-sm">
                  {selectedParticipant.alamat || '-'}
                </p>
              </div>
            </div>

            {/* Primary Check-in CTA */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setConfirmCheckinOpen(true)}
                disabled={checkingIn}
                className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#0F5132] px-6 py-3.5 text-base font-extrabold text-white shadow-sm transition-colors hover:bg-[#064E3B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] focus-visible:ring-offset-2 disabled:opacity-60"
              >
                {checkingIn ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Memproses Check-in...
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="h-5 w-5" />
                    {alreadyPresent
                      ? 'Cek Ulang Status & Nomor Urut'
                      : 'Check-in & Beri Nomor Urut'}
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Pre-Checkin Confirmation Modal */}
      <ConfirmModal
        open={confirmCheckinOpen && Boolean(selectedParticipant)}
        title={
          alreadyPresent
            ? 'Konfirmasi Cek Ulang Registrasi'
            : 'Konfirmasi Check-in & Pemberian Nomor Urut'
        }
        description={
          selectedParticipant
            ? alreadyPresent
              ? `Ananda ${selectedParticipant.namaAnak} sudah tercatat hadir. Cek ulang nomor urut dari server?`
              : `Pastikan ananda ${selectedParticipant.namaAnak} (Wali: ${selectedParticipant.namaAyah || '-'}) sudah hadir di meja registrasi.${
                  selectedMedical?.hasWarning
                    ? ' PERHATIAN: Peserta ini memiliki catatan medis khusus — pastikan tim dokter diinformasikan.'
                    : ''
                }`
            : ''
        }
        confirmLabel={alreadyPresent ? 'Cek Status' : 'Ya, Check-in Sekarang'}
        variant={selectedMedical?.hasWarning ? 'danger' : 'primary'}
        loading={checkingIn}
        onCancel={() => setConfirmCheckinOpen(false)}
        onConfirm={executeCheckin}
      />

      {/* Giant Queue Number Result Modal */}
      {queueModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="queue-modal-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="bg-[#0F5132] px-6 py-4 text-center text-white">
              <p className="text-xs font-bold tracking-wider text-amber-300 uppercase">
                {queueModal.alreadyCheckedIn
                  ? 'Nomor Urut Peserta (Sudah Check-in)'
                  : 'Registrasi Hari H Berhasil'}
              </p>
              <h3 id="queue-modal-title" className="mt-1 text-lg font-extrabold">
                Nomor Urut Antrean Khitan
              </h3>
            </div>

            <div className="p-6 text-center">
              <div className="mx-auto rounded-2xl border-2 border-emerald-200 bg-emerald-50/70 px-6 py-6">
                <p className="text-xs font-semibold tracking-wide text-emerald-800 uppercase">
                  Salin ke Kartu / Stiker Fisik
                </p>
                <p className="mt-2 font-mono text-7xl leading-none font-extrabold tracking-tight text-[#064E3B] tabular-nums sm:text-8xl">
                  {formatQueueNumber(queueModal.noUrut)}
                </p>
              </div>

              <div className="mt-5">
                <p className="text-xl font-extrabold text-slate-900">
                  {queueModal.participant.namaAnak}
                </p>
                <p className="mt-1 text-xs font-medium text-slate-500">
                  <span className="font-mono font-bold text-[#064E3B] tabular-nums">
                    {queueModal.participant.id}
                  </span>
                  {queueModal.jamDatang ? ` · Jam Datang: ${queueModal.jamDatang}` : ''}
                </p>
              </div>

              {checkMedicalWarnings(queueModal.participant).hasWarning && (
                <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-800">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                  <span>Ada catatan medis khusus — beri tanda untuk tim dokter!</span>
                </div>
              )}

              <div className="mt-6 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setPrintParticipant(queueModal.participant)}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#004D40]/25 bg-[#F2F9F5] px-4 py-2.5 text-xs font-bold text-[#004D40] transition-colors hover:bg-[#E1F3EE]"
                >
                  <Printer className="h-4 w-4" />
                  Cetak Form Persetujuan RS Nur Hidayah
                </button>

                <button
                  type="button"
                  onClick={resetForNextParticipant}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#0F5132] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#064E3B]"
                >
                  Selesai &amp; Lanjut Peserta Berikutnya
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConsentPrintModal
        open={Boolean(printParticipant)}
        participants={participants}
        sessionConfig={sessionConfig}
        focusParticipant={printParticipant}
        onClose={() => setPrintParticipant(null)}
      />
    </div>
  );
}
