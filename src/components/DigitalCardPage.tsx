import React, { useCallback, useEffect, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { QRCodeCanvas } from 'qrcode.react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Image as ImageIcon,
  Info,
  Loader2,
  MapPin,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react';
import { fetchParticipantCard } from '../api/gasApi';
import type { CardData } from '../types';
import { formatQueueNumber, formatUsia, isCheckedIn } from '../utils/helpers';
import { InstitutionLogo, PartnerLogosStrip } from './InstitutionLogo';
import { useToast } from './ToastProvider';

interface DigitalCardPageProps {
  participantId: string;
}

export function DigitalCardPage({ participantId }: DigitalCardPageProps) {
  const { showToast } = useToast();
  const cardRef = useRef<HTMLDivElement | null>(null);

  const [data, setData] = useState<CardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const loadCard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchParticipantCard(participantId);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat kartu peserta.');
    } finally {
      setLoading(false);
    }
  }, [participantId]);

  useEffect(() => {
    loadCard();
  }, [loadCard]);

  const generateCardCanvas = async () => {
    if (!cardRef.current) return null;
    return html2canvas(cardRef.current, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#FFFFFF',
      logging: false,
    });
  };

  const handleDownloadPng = async (forcePreview = false) => {
    if (!cardRef.current || !data || downloading) return;
    setDownloading(true);
    try {
      const canvas = await generateCardCanvas();
      if (!canvas) return;

      const fileName = `Kartu-Khitan-${data.id.replace(/[^a-zA-Z0-9-_]/g, '')}.png`;
      const dataUrl = canvas.toDataURL('image/png');

      if (forcePreview) {
        setPreviewImageUrl(dataUrl);
        return;
      }

      // Detect WhatsApp / social in-app browsers or iOS where <a download> is unreliable
      const ua = navigator.userAgent || '';
      const isInAppBrowser = /WhatsApp|FBAN|FBAV|Instagram|Line/i.test(ua);
      const isIOS = /iPad|iPhone|iPod/i.test(ua);

      // Prefer Web Share API with PNG File on mobile/iOS if supported
      if ((isIOS || isInAppBrowser) && typeof navigator.share === 'function') {
        try {
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/png')
          );
          if (blob) {
            const file = new File([blob], fileName, { type: 'image/png' });
            if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
              await navigator.share({
                files: [file],
                title: `Kartu Khitan Massal 2026 — ${data.namaAnak}`,
                text: `Kartu Kedatangan Digital Peserta ${data.id}`,
              });
              showToast({
                type: 'success',
                title: 'Menu simpan/bagikan dibuka',
                message: 'Pilih "Simpan Gambar" untuk menyimpan kartu ke galeri HP Anda.',
              });
              return;
            }
          }
        } catch (shareErr) {
          // If user simply cancelled the share sheet, do not show an error
          if (shareErr instanceof DOMException && shareErr.name === 'AbortError') {
            return;
          }
        }
      }

      // In-app browser fallback: show high-res image preview for direct long-press save
      if (isInAppBrowser) {
        setPreviewImageUrl(dataUrl);
        showToast({
          type: 'info',
          title: 'Tekan & tahan gambar kartu',
          message: 'Browser WhatsApp membatasi unduhan langsung. Tekan tahan gambar lalu pilih Simpan.',
        });
        return;
      }

      const link = document.createElement('a');
      link.download = fileName;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      showToast({
        type: 'success',
        title: 'Kartu berhasil disimpan',
        message: 'File PNG beresolusi tinggi telah diunduh ke perangkat Anda.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menyimpan kartu',
        message:
          err instanceof Error
            ? err.message
            : 'Terjadi kendala saat membuat gambar. Silakan coba lagi atau tangkap layar.',
      });
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-[#F8FAFC] px-4 py-8 sm:py-12">
        <div className="mx-auto w-full max-w-[540px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="h-2 bg-[#0F5132]" />
          <div className="space-y-6 p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <div className="h-14 w-14 animate-pulse rounded-xl bg-slate-100" />
              <div className="flex-1 space-y-2">
                <div className="mx-auto h-5 w-40 animate-pulse rounded bg-slate-200" />
                <div className="mx-auto h-3.5 w-28 animate-pulse rounded bg-slate-100" />
              </div>
              <div className="h-14 w-14 animate-pulse rounded-xl bg-slate-100" />
            </div>
            <div className="h-10 w-full animate-pulse rounded-xl bg-emerald-50" />
            <div className="space-y-3">
              <div className="h-4 w-28 animate-pulse rounded bg-slate-100" />
              <div className="h-7 w-64 animate-pulse rounded bg-slate-200" />
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
                <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
              </div>
              <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
            </div>
            <div className="mx-auto h-44 w-44 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <AlertCircle className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-slate-900">Kartu Peserta Tidak Ditemukan</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {error || `Data untuk ID Peserta "${participantId}" tidak tersedia.`}
          </p>
          <p className="mt-3 text-xs text-slate-500">
            Pastikan tautan yang Anda buka sesuai dengan pesan WhatsApp dari panitia.
          </p>
          <button
            type="button"
            onClick={loadCard}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F5132] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#064E3B]"
          >
            <RefreshCw className="h-4 w-4" />
            Muat Ulang Data
          </button>
        </div>
      </main>
    );
  }

  const checkedIn = isCheckedIn(data.statusKehadiran);
  const formattedQueue = formatQueueNumber(data.noUrut);
  const hasQueueNumber = checkedIn && formattedQueue !== '-';

  return (
    <main className="min-h-screen bg-[#F8FAFC] px-3 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-[540px]">
        {/* Executive Vertical E-Ticket Card (Export Target) */}
        <div
          ref={cardRef}
          className="card-capture-safe overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-[0_12px_32px_rgba(15,23,42,0.08)]"
        >
          {/* Institutional Top Trim */}
          <div className="flex h-2 w-full">
            <div className="h-full w-3/4 bg-[#0F5132]" />
            <div className="h-full w-1/4 bg-[#D97706]" />
          </div>

          <div className="px-5 pt-5 pb-6 sm:px-7 sm:pt-6 sm:pb-7">
            {/* 1. Kop Resmi 3 Kolom */}
            <header className="grid grid-cols-[1fr_1.15fr_1fr] items-center gap-2 sm:gap-3">
              {/* Left: Al-Andalus */}
              <div className="flex flex-col items-center text-center">
                <InstitutionLogo variant="alandalus" className="h-12 w-12 sm:h-14 sm:w-14" />
                <p className="mt-1.5 text-[9.5px] leading-[1.25] font-semibold text-[#1E293B] sm:text-[10.5px]">
                  Pesantren Islam Internasional Al-Andalus Putri
                </p>
              </div>

              {/* Center: Event Title */}
              <div className="flex flex-col items-center justify-center px-1 text-center">
                <p className="text-[15px] leading-tight font-extrabold tracking-tight text-[#064E3B] sm:text-[19px]">
                  KHITAN MASSAL
                </p>
                <div className="my-1 h-[2px] w-12 bg-[#D97706]" />
                <p className="text-[10.5px] font-bold tracking-wider text-[#B45309] sm:text-xs">
                  28 DESEMBER 2026
                </p>
              </div>

              {/* Right: Kab. Bogor */}
              <div className="flex flex-col items-center text-center">
                <InstitutionLogo variant="bogor" className="h-12 w-12 sm:h-14 sm:w-14" />
                <p className="mt-1.5 text-[9px] leading-[1.25] font-semibold text-[#1E293B] sm:text-[10px]">
                  Pemerintah Desa Balekambang, Kecamatan Jonggol, Kabupaten Bogor
                </p>
              </div>
            </header>

            {/* Integrated 4 Partner Logos inside Kop Resmi Header */}
            <div className="mt-3.5 border-t border-[#F1F5F9] pt-3">
              <PartnerLogosStrip surface="light" size="sm" showCaption />
            </div>

            {/* Double Horizontal Line (Emerald & Gold) */}
            <div className="mt-3.5 space-y-[3px]">
              <div className="h-[2.5px] w-full bg-[#0F5132]" />
              <div className="h-[1.5px] w-full bg-[#D97706]" />
            </div>

            {/* 2. Badge Judul */}
            <div className="mt-4 rounded-xl bg-[#0F5132] px-4 py-2.5 text-center">
              <h1 className="text-xs font-bold tracking-[0.08em] text-[#FFFFFF] sm:text-[13px]">
                KARTU KONFIRMASI &amp; KEDATANGAN PESERTA
              </h1>
            </div>

            {/* Dynamic Check-in Status Banner */}
            {hasQueueNumber && (
              <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-center">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0F5132]" />
                <span className="text-xs font-extrabold tracking-wide text-[#064E3B] sm:text-[13px]">
                  SUDAH REGISTRASI — NO. URUT: <span className="font-mono tabular-nums">{formattedQueue}</span>
                </span>
              </div>
            )}

            {/* 3. Detail Peserta */}
            <section className="mt-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3.5">
                <div>
                  <p className="text-[11px] font-semibold text-[#64748B]">Nama Lengkap Peserta</p>
                  <p className="mt-0.5 text-xl leading-snug font-extrabold text-[#0F172A] sm:text-2xl">
                    {data.namaAnak || '-'}
                  </p>
                </div>
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1.5 text-right">
                  <p className="text-[10px] font-semibold text-[#92400E]">ID Peserta</p>
                  <p className="font-mono text-sm font-bold text-[#064E3B] tabular-nums sm:text-base">
                    {data.id}
                  </p>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-medium text-[#64748B]">Usia Anak</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#0F172A]">{formatUsia(data.usia)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#64748B]">Nama Ayah / Wali</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#0F172A]">{data.namaAyah || '-'}</p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-[11px] font-medium text-[#64748B]">Alamat Domisili</p>
                  <p className="mt-0.5 text-sm leading-relaxed font-medium text-[#1E293B]">
                    {data.alamat || '-'}
                  </p>
                </div>
              </div>
            </section>

            {/* 4. Blok Jadwal & Lokasi */}
            <section className="mt-5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <p className="text-[11px] font-bold tracking-wide text-[#0F5132]">
                JADWAL &amp; LOKASI PELAKSANAAN
              </p>
              <div className="mt-3 space-y-2.5 text-sm">
                <div className="flex items-start gap-2.5">
                  <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5132]" />
                  <div>
                    <span className="text-[#64748B]">Hari / Tanggal: </span>
                    <span className="font-bold text-[#0F172A]">Senin, 28 Desember 2026</span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5132]" />
                  <div>
                    <span className="text-[#64748B]">Waktu: </span>
                    <span className="font-bold text-[#0F172A]">08.00 – 17.00 WIB (Selesai)</span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5132]" />
                  <div>
                    <span className="text-[#64748B]">Lokasi: </span>
                    <span className="font-bold text-[#0F172A]">
                      Pesantren Islam Internasional Al-Andalus Putri
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* 5. QR Code Resmi */}
            <section className="mt-5 flex flex-col items-center text-center">
              <div className="rounded-2xl border-2 border-[#0F5132] bg-[#FFFFFF] p-3">
                <QRCodeCanvas
                  value={data.id}
                  size={172}
                  level="H"
                  bgColor="#FFFFFF"
                  fgColor="#064E3B"
                  includeMargin={false}
                />
              </div>
              <p className="mt-2 font-mono text-xs font-bold tracking-wider text-[#064E3B] tabular-nums">
                {data.id}
              </p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#475569]">
                Tunjukkan QR Code ini di meja registrasi Hari H untuk pengambilan Nomor Urut
              </p>
            </section>

            {/* 6. Kotak Catatan Persiapan */}
            <section className="mt-5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                <div className="text-xs leading-relaxed text-[#78350F]">
                  <span className="font-bold text-[#92400E]">Catatan Persiapan: </span>
                  Mohon ananda sudah sarapan sebelum datang, mengenakan sarung/celana longgar, dan
                  membawa kartu ini (di HP atau dicetak).
                </div>
              </div>
            </section>

            {/* 7. Footer Mitra */}
            <footer className="mt-5 border-t border-[#E2E8F0] pt-3.5 text-center">
              <p className="text-[10.5px] leading-relaxed text-[#64748B]">
                Diselenggarakan oleh{' '}
                <span className="font-semibold text-[#334155]">
                  Pesantren Islam Internasional Al-Andalus Putri
                </span>{' '}
                bekerja sama dengan{' '}
                <span className="font-semibold text-[#334155]">
                  Pemerintah Desa Balekambang, Yayasan Al Furqon Magelang &amp; Rumah Sakit Nur
                  Hidayah Yogyakarta.
                </span>
              </p>
            </footer>
          </div>
        </div>

        {/* Download CTA Below Card (Excluded from PNG Capture) */}
        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            onClick={() => handleDownloadPng(false)}
            disabled={downloading}
            className="flex min-h-[50px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#0F5132] px-6 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#064E3B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5132] focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {downloading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Menyiapkan Gambar Resolusi Tinggi...
              </>
            ) : (
              <>
                <Download className="h-5 w-5" />
                Simpan Kartu ke Galeri (PNG)
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleDownloadPng(true)}
            disabled={downloading}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            <ImageIcon className="h-4 w-4 text-[#0F5132]" />
            Buka Mode Gambar (Jika Unduhan Diblokir Browser WA/iOS)
          </button>

          <p className="text-center text-xs text-slate-500">
            Simpan kartu ini di galeri HP Anda agar mudah ditunjukkan meski tanpa koneksi internet.
          </p>
        </div>
      </div>

      {/* Long-press Image Preview Modal for WhatsApp In-App Browser & iOS */}
      {previewImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau Gambar Kartu"
        >
          <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <Share2 className="h-4 w-4 text-[#0F5132]" />
                <p className="text-sm font-bold text-slate-900">Simpan ke Galeri HP</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImageUrl(null)}
                aria-label="Tutup pratinjau"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-amber-50 px-4 py-2.5 text-center text-xs font-semibold text-amber-900">
              Tekan &amp; tahan (long press) pada gambar kartu di bawah lalu pilih{' '}
              <span className="underline">Simpan ke Foto / Download Gambar</span>.
            </div>
            <div className="overflow-y-auto bg-slate-100 p-4">
              <img
                src={previewImageUrl}
                alt={`Kartu Khitan Massal ${data.id}`}
                className="mx-auto w-full rounded-xl shadow-md"
              />
            </div>
            <div className="border-t border-slate-200 p-3">
              <button
                type="button"
                onClick={() => setPreviewImageUrl(null)}
                className="min-h-[42px] w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
