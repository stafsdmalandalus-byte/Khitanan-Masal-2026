import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import type { Participant, SessionConfigItem } from '../types';
import {
  DEFAULT_SESSION_CONFIG,
  LOGO_NUR_HIDAYAH,
  formatUsia,
  isCheckedIn,
  resolveParticipantSession,
} from '../utils/helpers';
import { getCompactPrintLogo } from '../utils/printLogos';

interface ConsentPrintModalProps {
  open: boolean;
  participants: Participant[];
  sessionConfig?: SessionConfigItem[];
  /** When passed, opens directly for that single participant (e.g., right after Check-in). */
  focusParticipant?: Participant | null;
  onClose: () => void;
}

type PrintScope = 'single' | 'all' | 'hadir' | 'sesi1' | 'sesi2' | 'sesi3' | 'sesi4';

const CONSENT_INFO_ROWS = [
  { no: 1, jenis: 'Diagnosa (WD & DD)', isi: 'Indikasi Sirkumsisi' },
  { no: 2, jenis: 'Dasar Diagnosa', isi: 'Klinis, Pemeriksaan Fisik' },
  { no: 3, jenis: 'Tindakan Kedokteran', isi: 'Sirkumsisi (Sunat/Khitan).' },
  {
    no: 4,
    jenis: 'Indikasi Tindakan',
    isi: 'Fimosis / Parafimosis / Balanopostatitis / Balanitis',
  },
  {
    no: 5,
    jenis: 'Tata Cara',
    isi: 'Bius lokal, pembersihan area preputium (kulup), pemotongan preputium menggunakan couter, penjahitan (heacting), pemberian obat salep di sekitar jahitan, dan penutupan area jahitan dengan perban',
  },
  {
    no: 6,
    jenis: 'Tujuan',
    isi: 'Menghilangkan kulit penutup kulup (preputium) gland penis',
  },
  {
    no: 7,
    jenis: 'Risiko',
    isi: 'Nyeri, rasa terbakar, perdarahan, infeksi pada area yang di khitan,',
  },
  {
    no: 8,
    jenis: 'Komplikasi',
    isi: 'Perdarahan, infeksi, kulit bekas luka mengeras, kulup yang dibuang terlalu pendek atau terlalu panjang, penyembuhan berlangsung lama, perlunya prosedur khitan ulang.',
  },
  {
    no: 9,
    jenis: 'Prognosis',
    isi: 'Dubia ad bonam (kecenderungan sembuh dan berfungsi baik)',
  },
  { no: 10, jenis: 'Alternatif & risiko', isi: 'Sirkumsisi dengan bius total' },
] as const;

interface ConsentSingleFormProps {
  participant: Participant | null;
  tanggalKhitan: string;
  pemberiInformasi: string;
  penerimaInformasi: string;
  logoSrc: string;
}

function ConsentSingleForm({
  participant,
  tanggalKhitan,
  pemberiInformasi,
  penerimaInformasi,
  logoSrc,
}: ConsentSingleFormProps) {
  return (
    <div
      className="w-full min-w-0 overflow-hidden bg-white text-[#000000] select-text"
      style={{ fontFamily: '"Cambria", "Caladea", Georgia, "Times New Roman", serif' }}
    >
      {/* 1. Top Hospital Header Box (exact PDF 46.4% / 53.6% proportions) */}
      <div className="grid grid-cols-[46.4%_53.6%] border border-black">
        <div className="flex min-w-0 items-center gap-[5px] px-[6px] py-[4px]">
          <img
            src={logoSrc}
            alt="RS Nur Hidayah"
            className="h-[48px] w-[48px] shrink-0 object-contain"
          />
          <div className="min-w-0 flex-1 text-center text-[8pt] leading-[1.2] print:text-[7.4pt]">
            <p className="font-bold">RS NUR HIDAYAH</p>
            <p>Jl. Imogiri Timur Km 11,5 Trimulyo,</p>
            <p>Jetis Bantul Yogyakarta</p>
            <p>Telp 082230970461</p>
          </div>
        </div>

        <div className="flex min-w-0 flex-col border-l border-black">
          <div className="flex items-center gap-[5px] border-b border-black px-[6px] py-[3px] text-[8pt] print:text-[7.4pt]">
            <span className="shrink-0">No. RM :</span>
            <div className="flex items-center">
              <span className="inline-block h-[14px] w-[14px] border border-black bg-white" />
              <span className="inline-block h-[14px] w-[14px] border-y border-r border-black bg-white" />
              <span className="mx-[2px] text-[7pt] leading-none font-bold">-</span>
              <span className="inline-block h-[14px] w-[14px] border border-black bg-white" />
              <span className="inline-block h-[14px] w-[14px] border-y border-r border-black bg-white" />
              <span className="mx-[2px] text-[7pt] leading-none font-bold">-</span>
              <span className="inline-block h-[14px] w-[14px] border border-black bg-white" />
              <span className="inline-block h-[14px] w-[14px] border-y border-r border-black bg-white" />
            </div>
          </div>
          <div className="flex flex-1 items-center justify-center px-[5px] py-[5px] text-center text-[8pt] leading-[1.22] font-bold uppercase underline underline-offset-2 print:text-[7.4pt]">
            PERNYATAAN PERSETUJUAN TINDAKAN KEDOKTERAN SIRKUMSISI (KHITAN MASSAL)
          </div>
        </div>
      </div>

      {/* 2. Gray Sub-header Bar (Cambria 9pt Bold) */}
      <div className="border-x border-b border-black bg-[#CCCCCC] px-2 py-[2.5px] text-center text-[9pt] leading-[1.2] font-bold uppercase print:text-[8.2pt]">
        PEMBERIAN INFORMASI DAN PERSETUJUAN TINDAKAN SIRKUMSISI (KHITAN MASSAL)
      </div>

      {/* 3. Open-Sided Metadata Section (Cambria 8pt, exact PDF 36.7% / 63.3% alignment) */}
      <div className="text-[8pt] leading-[1.24] print:text-[7.4pt]">
        <div className="grid grid-cols-[36.7%_63.3%] border-b border-black py-[2.5px] pl-[4px]">
          <span className="min-w-0">Dokter Pelaksana Tindakan</span>
          <span className="min-w-0 overflow-hidden whitespace-nowrap">
            : TIM KHITAN RS NUR HIDAYAH
          </span>
        </div>

        <div className="space-y-[1.5px] pt-[3.5px] pb-[5px] pl-[4px]">
          <div className="grid grid-cols-[36.7%_63.3%]">
            <span className="min-w-0">Tanggal Pelaksanaan khitan</span>
            <span className="min-w-0 overflow-hidden whitespace-nowrap">
              :{' '}
              {tanggalKhitan.trim() ||
                '...................................................................................'}
            </span>
          </div>
          <div className="grid grid-cols-[36.7%_63.3%]">
            <span className="min-w-0">Pemberi Informasi</span>
            <span className="min-w-0 overflow-hidden whitespace-nowrap">
              :{' '}
              {pemberiInformasi.trim() ||
                '...................................................................................'}
            </span>
          </div>
          <div className="grid grid-cols-[36.7%_44.3%_19%]">
            <span className="min-w-0">Nama Pasien</span>
            <span className="min-w-0 overflow-hidden pr-1 whitespace-nowrap">
              :{' '}
              <span className="font-bold">
                {participant?.namaAnak || '.................................................'}
              </span>
            </span>
            <span className="min-w-0 overflow-hidden whitespace-nowrap">
              Umur :{' '}
              <span className="font-bold">
                {participant ? formatUsia(participant.usia) : '............'}
              </span>
            </span>
          </div>
          <div className="grid grid-cols-[36.7%_44.3%_19%] items-start">
            <span className="min-w-0 leading-[1.15]">Penerima Informasi/ Pemberi Persetujuan</span>
            <span className="min-w-0 overflow-hidden pr-1 whitespace-nowrap">
              :{' '}
              {penerimaInformasi.trim() ? (
                <span className="font-bold">{penerimaInformasi.trim()}</span>
              ) : (
                '.........................................................'
              )}
            </span>
            <span className="min-w-0 overflow-hidden whitespace-nowrap">Umur : ............</span>
          </div>
          <div className="grid grid-cols-[36.7%_63.3%]">
            <span />
            <span className="min-w-0">
              Hubungan dengan pasien : Suami/ istri/ Anak/ Ibu/ Ayah / Diri Sendiri.
            </span>
          </div>
          <div className="grid grid-cols-[36.7%_63.3%]">
            <span />
            <span className="min-w-0">Jenis Kelamin : ( Laki -laki/ Perempuan* )</span>
          </div>
        </div>
      </div>

      {/* 4. Unified 11-Row Table + Bottom Signature Grid (exact PDF col widths: 4.9% / 19.9% / 53.6% / 21.6%) */}
      <table className="w-full table-fixed border-collapse border border-black text-[8pt] leading-[1.18] print:text-[7.4pt]">
        <colgroup>
          <col style={{ width: '4.9%' }} />
          <col style={{ width: '19.9%' }} />
          <col style={{ width: '53.6%' }} />
          <col style={{ width: '21.6%' }} />
        </colgroup>
        <thead>
          <tr className="bg-[#BFBFBF] text-center text-[8pt] font-bold">
            <th className="border border-black px-[2px] py-[2.5px]">No</th>
            <th className="border border-black px-[4px] py-[2.5px]">JENIS INFORMASI</th>
            <th className="border border-black px-[4px] py-[2.5px]">ISI INFORMASI</th>
            <th className="border border-black px-[4px] py-[2.5px]">TANDA √</th>
          </tr>
        </thead>
        <tbody>
          {CONSENT_INFO_ROWS.map((row) => (
            <tr key={row.no}>
              <td className="border border-black px-[2px] py-[2px] text-center align-top">
                {row.no}
              </td>
              <td className="border border-black px-[5px] py-[2px] align-top">{row.jenis}</td>
              <td className="border border-black px-[5px] py-[2px] align-top">{row.isi}</td>
              <td className="border border-black px-[4px] py-[2px] text-center align-middle">
                √
              </td>
            </tr>
          ))}
          <tr>
            <td className="border border-black px-[2px] py-[2px] text-center align-top">11</td>
            <td className="border border-black px-[5px] py-[2px] align-top">Lain-Lain</td>
            <td className="border border-black px-[5px] py-[2px] align-top">-</td>
            <td className="border border-black px-[4px] py-[2px] text-center align-middle" />
          </tr>

          {/* Bottom Row 1: Doctor Explanation Declaration & Signature */}
          <tr>
            <td colSpan={3} className="border border-black px-[5px] py-[3px] align-top leading-[1.24]">
              Dengan ini menyatakan bahwa saya telah menerangkan hal – hal di atas secara benar dan
              jelas dan memberikan kesempatan untuk bertanya dan/ atau berdiskusi
            </td>
            <td className="border border-black px-[3px] py-[3px] text-center align-top">
              <div className="flex min-h-[44px] flex-col justify-between overflow-hidden">
                <span>Yang Menyatakan</span>
                {pemberiInformasi.trim() ? (
                  <span className="font-bold leading-[1.15] break-words">
                    ({pemberiInformasi.trim()})
                  </span>
                ) : (
                  <span className="whitespace-nowrap">(dr.......................)</span>
                )}
              </div>
            </td>
          </tr>

          {/* Bottom Row 2: Patient/Parent Consent Declaration & Signatures */}
          <tr>
            <td colSpan={3} className="border border-black px-[5px] py-[3px] align-top leading-[1.22]">
              Dengan ini menyatakan bahwa saya telah menerima informasi sebagaimana di atas yang
              saya beri tanda/paraf di kolom kanannya, dan telah memahami manfaat tindakan tersebut
              sebagaimana telah dijelaskan seperti di atas kepada saya, termasuk risiko dan
              komplikasi yang mungkin timbul. Saya juga menyadari bahwa oleh karena ilmu kedokteran
              bukanlah ilmu pasti, maka keberhasilan tindakan kedokteran bukanlah keniscayaan,
              melainkan sangat bergantung kepada izin Tuhan Yang Maha Esa.
            </td>
            <td className="border border-black px-[3px] py-[3px] text-center align-top">
              <div className="flex min-h-[92px] flex-col justify-between overflow-hidden">
                <div className="flex flex-col justify-between">
                  <span>Yang Menyatakan</span>
                  {penerimaInformasi.trim() ? (
                    <span className="mt-[22px] font-bold leading-[1.15] break-words">
                      ({penerimaInformasi.trim()})
                    </span>
                  ) : (
                    <span className="mt-[26px] whitespace-nowrap">(.........................)</span>
                  )}
                </div>
                <div className="mt-[6px] flex flex-col justify-between">
                  <span>Saksi Pihak Pasien</span>
                  <span className="mt-[26px] whitespace-nowrap">(.........................)</span>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function ConsentPrintModal({
  open,
  participants,
  sessionConfig = DEFAULT_SESSION_CONFIG,
  focusParticipant = null,
  onClose,
}: ConsentPrintModalProps) {
  const sortedParticipants = useMemo(
    () => [...participants].sort((a, b) => a.id.localeCompare(b.id)),
    [participants]
  );

  const [scope, setScope] = useState<PrintScope>('single');
  const [selectedSingleId, setSelectedSingleId] = useState<string>('');
  const [pemberiInformasi, setPemberiInformasi] = useState('dr. Indriani Alfatiri');
  const [penerimaManual, setPenerimaManual] = useState('');
  const [penerimaUseData, setPenerimaUseData] = useState(false);
  const [tanggalKhitan, setTanggalKhitan] = useState('Senin, 28 Desember 2026');
  const [compactLogo, setCompactLogo] = useState<string>(LOGO_NUR_HIDAYAH);

  useEffect(() => {
    if (!open) return;
    setPenerimaManual('');
    if (focusParticipant) {
      setScope('single');
      setSelectedSingleId(focusParticipant.id);
    } else {
      setScope('all');
      if (!selectedSingleId && sortedParticipants[0]) {
        setSelectedSingleId(sortedParticipants[0].id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, focusParticipant?.id]);

  useEffect(() => {
    if (!open) return;
    document.body.classList.add('printing-consent-modal');
    let cancelled = false;
    getCompactPrintLogo(LOGO_NUR_HIDAYAH, 192).then((url) => {
      if (!cancelled) setCompactLogo(url);
    });
    return () => {
      cancelled = true;
      document.body.classList.remove('printing-consent-modal');
    };
  }, [open]);

  // Each landscape sheet contains 2 identical forms for 1 child (rangkap 2: arsip RS & keluarga/panitia)
  const pages = useMemo(() => {
    if (scope === 'single') {
      const target =
        (focusParticipant && focusParticipant.id === selectedSingleId
          ? focusParticipant
          : sortedParticipants.find((p) => p.id === selectedSingleId)) ??
        focusParticipant ??
        sortedParticipants[0] ??
        null;
      return target ? [target] : [];
    }

    if (scope === 'hadir') {
      return sortedParticipants.filter((p) => isCheckedIn(p.statusKehadiran));
    }
    if (scope === 'sesi1' || scope === 'sesi2' || scope === 'sesi3' || scope === 'sesi4') {
      const targetId = Number(scope.replace('sesi', ''));
      return sortedParticipants.filter(
        (p) => resolveParticipantSession(p, sessionConfig).id === targetId
      );
    }
    return sortedParticipants;
  }, [scope, focusParticipant, selectedSingleId, sortedParticipants, sessionConfig]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="consent-print-root fixed inset-0 z-50 flex flex-col bg-slate-900/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consent-print-title"
    >
      <style>{`@media print { @page { size: A4 landscape; margin: 7mm 8mm; } }`}</style>

      {/* Interactive Toolbar (hidden automatically when printing) */}
      <div className="consent-print-toolbar shrink-0 border-b border-[#CBE5DD] bg-white px-4 py-3 shadow-sm sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="consent-print-title" className="text-sm font-extrabold text-[#004D40] sm:text-base">
              Cetak Form Persetujuan RS Nur Hidayah (Rangkap 2)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={pages.length === 0}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#004D40] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00382F] disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="h-4 w-4 text-[#F2C200]" />
              Cetak / Simpan PDF ({pages.length} Lembar)
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau cetak"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Print Filter & Options Controls */}
        <div className="mx-auto mt-3 flex max-w-6xl flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs">
          <div className="flex items-center gap-2">
            <label htmlFor="consent-print-scope" className="font-bold text-slate-700">
              Filter Cetak:
            </label>
            <select
              id="consent-print-scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as PrintScope)}
              className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 focus:border-[#004D40] focus:bg-white focus:outline-none"
            >
              <option value="single">Satuan (1 Anak = 1 Lembar)</option>
              <option value="all">Semua Peserta ({participants.length} Anak)</option>
              <option value="hadir">
                Sudah Check-in / Hadir ({participants.filter((p) => isCheckedIn(p.statusKehadiran)).length} Anak)
              </option>
              {sessionConfig.map((s) => (
                <option key={s.id} value={`sesi${s.id}`}>
                  {s.nama} ({s.jam})
                </option>
              ))}
            </select>
          </div>

          {scope === 'single' && sortedParticipants.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="consent-single-select" className="font-semibold text-slate-600">
                Pilih Anak:
              </label>
              <select
                id="consent-single-select"
                value={selectedSingleId}
                onChange={(e) => setSelectedSingleId(e.target.value)}
                className="min-h-[34px] max-w-[230px] truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 focus:border-[#004D40] focus:bg-white focus:outline-none"
              >
                {sortedParticipants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id} — {p.namaAnak}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-2">
            <label htmlFor="consent-date-input" className="font-semibold text-slate-600">
              Tanggal:
            </label>
            <input
              id="consent-date-input"
              type="text"
              value={tanggalKhitan}
              onChange={(e) => setTanggalKhitan(e.target.value)}
              placeholder="Kosongkan untuk tulis tangan"
              className="min-h-[34px] w-44 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800 focus:border-[#004D40] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="consent-doctor-input" className="font-semibold text-slate-600">
              Pemberi Informasi:
            </label>
            <input
              id="consent-doctor-input"
              type="text"
              value={pemberiInformasi}
              onChange={(e) => setPemberiInformasi(e.target.value)}
              placeholder="Kosongkan / ketik nama"
              className="min-h-[34px] w-40 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#004D40] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="consent-receiver-input" className="font-semibold text-slate-600">
              Penerima Informasi:
            </label>
            <div className="flex items-center">
              <input
                id="consent-receiver-input"
                type="text"
                value={
                  penerimaUseData
                    ? scope === 'single'
                      ? pages[0]?.namaAyah || ''
                      : 'Sesuai Data (Ayah/Wali)'
                    : penerimaManual
                }
                onFocus={() => {
                  if (penerimaUseData && scope !== 'single') {
                    setPenerimaUseData(false);
                    setPenerimaManual('');
                  }
                }}
                onChange={(e) => {
                  setPenerimaUseData(false);
                  setPenerimaManual(e.target.value);
                }}
                placeholder="Kosongkan / ketik nama"
                className={`min-h-[34px] w-40 rounded-l-lg border border-slate-200 px-2.5 py-1 text-xs focus:border-[#004D40] focus:bg-white focus:outline-none ${
                  penerimaUseData
                    ? 'bg-emerald-50/70 font-semibold text-[#004D40]'
                    : 'bg-slate-50 text-slate-800 placeholder:text-slate-400'
                }`}
              />
              <button
                type="button"
                onClick={() => setPenerimaUseData((prev) => !prev)}
                aria-pressed={penerimaUseData}
                title="Isi otomatis dari data Ayah/Wali peserta"
                className={`min-h-[34px] rounded-r-lg border border-l-0 px-2.5 py-1 text-[11px] font-bold transition-colors whitespace-nowrap ${
                  penerimaUseData
                    ? 'border-[#004D40] bg-[#004D40] text-white'
                    : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Sesuai Data
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Landscape Sheet Preview (matches PDF 935.6pt x 612.1pt proportions -> ~1140px) */}
      <div className="consent-print-scroll flex-1 overflow-auto p-4 sm:p-6">
        {pages.length === 0 ? (
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm font-bold text-slate-800">Belum ada peserta pada filter ini</p>
            <p className="mt-1 text-xs text-slate-500">
              Pilih "Semua Peserta" atau "Satuan" di atas untuk melihat pratinjau cetak.
            </p>
          </div>
        ) : (
          <div className="consent-print-list mx-auto space-y-6">
            {pages.map((participant) => {
              const resolvedPenerima = penerimaUseData
                ? participant.namaAyah || ''
                : penerimaManual;

              return (
                <div
                  key={participant.id}
                  className="consent-sheet-page mx-auto rounded-xl border border-slate-300 bg-white p-6 shadow-xl print:p-0"
                >
                  <div className="consent-print-toolbar mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                    <span>
                      Lembar Landscape (Rangkap 2) ·{' '}
                      <strong className="text-slate-700">
                        {participant.id} — {participant.namaAnak}
                      </strong>
                    </span>
                    <span>Kiri &amp; Kanan identik (arsip RS &amp; keluarga/panitia)</span>
                  </div>

                  <div className="consent-two-up">
                    <div className="consent-half-col">
                      <ConsentSingleForm
                        participant={participant}
                        tanggalKhitan={tanggalKhitan}
                        pemberiInformasi={pemberiInformasi}
                        penerimaInformasi={resolvedPenerima}
                        logoSrc={compactLogo}
                      />
                    </div>

                    <div className="consent-half-col">
                      <ConsentSingleForm
                        participant={participant}
                        tanggalKhitan={tanggalKhitan}
                        pemberiInformasi={pemberiInformasi}
                        penerimaInformasi={resolvedPenerima}
                        logoSrc={compactLogo}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
