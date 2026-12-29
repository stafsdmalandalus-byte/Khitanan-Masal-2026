import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Gift,
  Loader2,
  PackageCheck,
  Printer,
  RotateCcw,
  Search,
  Stethoscope,
} from 'lucide-react';
import { setGiftPickupStatus } from '../api/dataService';
import type { GiftPickupMap, GiftPickupRecord, Participant, SessionConfigItem } from '../types';
import {
  DEFAULT_SESSION_CONFIG,
  exportGiftRecipientsCsv,
  formatQueueNumber,
  formatUsia,
  isCheckedIn,
  parseQueueNumber,
  resolveParticipantSession,
} from '../utils/helpers';
import { useToast } from './ToastProvider';

interface GiftDistributionTabProps {
  participants: Participant[];
  loading: boolean;
  sessionConfig?: SessionConfigItem[];
  giftPickups: GiftPickupMap;
  onUpdateLocalGiftPickup: (id: string, record: GiftPickupRecord) => void;
}

type GiftFilter = 'siap' | 'sudah' | 'proses' | 'semua';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function GiftDistributionTab({
  participants,
  loading,
  sessionConfig = DEFAULT_SESSION_CONFIG,
  giftPickups,
  onUpdateLocalGiftPickup,
}: GiftDistributionTabProps) {
  const { showToast } = useToast();
  const [filter, setFilter] = useState<GiftFilter>('siap');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Present participants sorted ascending by queue number
  const presentParticipants = useMemo(() => {
    return participants
      .filter((p) => isCheckedIn(p.statusKehadiran))
      .sort((a, b) => parseQueueNumber(a.noUrut) - parseQueueNumber(b.noUrut));
  }, [participants]);

  const counts = useMemo(() => {
    let siap = 0;
    let sudah = 0;
    let proses = 0;

    for (const p of presentParticipants) {
      const claimed = Boolean(giftPickups[p.id]?.claimed);
      if (claimed) {
        sudah++;
      } else if (p.statusTindakan === 'Selesai') {
        siap++;
      } else {
        proses++;
      }
    }

    return {
      siap,
      sudah,
      proses,
      semua: presentParticipants.length,
    };
  }, [presentParticipants, giftPickups]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return presentParticipants.filter((p) => {
      const claimed = Boolean(giftPickups[p.id]?.claimed);
      const isDone = p.statusTindakan === 'Selesai';

      if (filter === 'siap' && !(isDone && !claimed)) return false;
      if (filter === 'sudah' && !claimed) return false;
      if (filter === 'proses' && (isDone || claimed)) return false;

      if (!q) return true;
      return (
        p.namaAnak.toLowerCase().includes(q) ||
        p.namaAyah.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        formatQueueNumber(p.noUrut).includes(q)
      );
    });
  }, [presentParticipants, giftPickups, filter, search]);

  const handleToggleGift = async (participant: Participant, nextClaimed: boolean) => {
    if (updatingId === participant.id) return;
    const previousRecord: GiftPickupRecord = giftPickups[participant.id] ?? {
      claimed: false,
      jamAmbil: '',
    };

    const optimisticJam = nextClaimed
      ? new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
          .format(new Date())
          .replace(/\./g, ':')
      : '';

    onUpdateLocalGiftPickup(participant.id, {
      claimed: nextClaimed,
      jamAmbil: optimisticJam,
    });
    setUpdatingId(participant.id);

    try {
      const saved = await setGiftPickupStatus(participant.id, nextClaimed);
      onUpdateLocalGiftPickup(participant.id, saved);
      showToast({
        type: nextClaimed ? 'success' : 'info',
        title: nextClaimed ? 'Bingkisan Diberikan' : 'Status Bingkisan Dibatalkan',
        message: nextClaimed
          ? `No. Urut ${formatQueueNumber(participant.noUrut)} — ${participant.namaAnak} sudah menerima bingkisan.`
          : `No. Urut ${formatQueueNumber(participant.noUrut)} — ${participant.namaAnak} dikembalikan ke daftar siap ambil.`,
      });
    } catch (err) {
      onUpdateLocalGiftPickup(participant.id, previousRecord);
      showToast({
        type: 'error',
        title: 'Gagal menyimpan status bingkisan',
        message:
          err instanceof Error
            ? err.message
            : 'Status dikembalikan. Periksa koneksi internet lalu coba lagi.',
      });
    } finally {
      setUpdatingId(null);
    }
  };

  // All participants who have claimed gift packages, sorted ascending by queue number
  const claimedRecipients = useMemo(() => {
    return participants
      .filter((p) => Boolean(giftPickups[p.id]?.claimed))
      .sort((a, b) => {
        const diff = parseQueueNumber(a.noUrut) - parseQueueNumber(b.noUrut);
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      });
  }, [participants, giftPickups]);

  const handleExportGiftCsv = () => {
    if (claimedRecipients.length === 0) {
      showToast({
        type: 'info',
        title: 'Belum ada penerima bingkisan',
        message: 'Data akan tersedia setelah ada peserta yang dicentang sudah mengambil bingkisan.',
      });
      return;
    }
    const total = exportGiftRecipientsCsv(participants, giftPickups);
    showToast({
      type: 'success',
      title: 'Laporan CSV berhasil diunduh',
      message: `${total} penerima bingkisan (urut No. Urut & Nama) siap dibuka di Excel / Sheets.`,
    });
  };

  const handleCopyGiftReportText = async () => {
    if (claimedRecipients.length === 0) {
      showToast({
        type: 'info',
        title: 'Belum ada penerima bingkisan',
        message: 'Belum ada data untuk disalin.',
      });
      return;
    }
    const lines = claimedRecipients.map(
      (p, idx) =>
        `${idx + 1}. No. Urut ${formatQueueNumber(p.noUrut)} — ${p.namaAnak || '-'} (${p.id})`
    );
    const text =
      `*LAPORAN PENERIMA BINGKISAN — KHITAN MASSAL 2026*\n` +
      `Pesantren Islam Internasional Al-Andalus Putri & Pemdes Balekambang\n` +
      `Total Penerima Bingkisan: *${claimedRecipients.length} Anak*\n\n` +
      lines.join('\n');

    try {
      await navigator.clipboard.writeText(text);
      showToast({
        type: 'success',
        title: 'Daftar penerima disalin',
        message: `Total ${claimedRecipients.length} penerima bingkisan siap ditempel ke WhatsApp / catatan.`,
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Gagal menyalin otomatis',
        message: 'Gunakan tombol Export CSV atau Cetak PDF di samping.',
      });
    }
  };

  const handlePrintGiftReport = () => {
    if (claimedRecipients.length === 0) {
      showToast({
        type: 'info',
        title: 'Belum ada penerima bingkisan',
        message: 'Belum ada peserta yang tercatat menerima bingkisan.',
      });
      return;
    }

    const printedAt = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date());

    const rowsHtml = claimedRecipients
      .map((p, idx) => {
        const gift = giftPickups[p.id];
        return (
          `<tr>` +
          `<td class="c-no">${idx + 1}</td>` +
          `<td class="c-urut">${escapeHtml(formatQueueNumber(p.noUrut))}</td>` +
          `<td class="c-id">${escapeHtml(p.id)}</td>` +
          `<td class="c-nama">${escapeHtml(p.namaAnak || '-')}</td>` +
          `<td class="c-usia">${escapeHtml(formatUsia(p.usia))}</td>` +
          `<td class="c-ayah">${escapeHtml(p.namaAyah || '-')}</td>` +
          `<td class="c-jam">${escapeHtml(gift?.jamAmbil ? `${gift.jamAmbil} WIB` : '-')}</td>` +
          `</tr>`
        );
      })
      .join('');

    const htmlDoc = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Laporan Penerima Bingkisan - Khitan Massal 2026</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 0; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; color: #0f172a; font-size: 11px; }
  .header { border-bottom: 2px solid #004D40; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
  .title { font-size: 15px; font-weight: 800; color: #004D40; margin: 0; }
  .sub { font-size: 11px; color: #475569; margin: 2px 0 0; }
  .meta { text-align: right; font-size: 10px; color: #64748b; }
  .summary { display: flex; gap: 10px; margin-bottom: 12px; }
  .sum-box { flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
  .sum-box.primary { border-color: #004D40; background: #ECF8F5; }
  .sum-lbl { font-size: 10px; color: #475569; font-weight: 600; }
  .sum-val { font-size: 18px; font-weight: 800; color: #004D40; margin-top: 2px; font-variant-numeric: tabular-nums; }
  table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 7px; }
  thead th { background: #004D40; color: #ffffff; font-weight: 700; text-align: left; }
  tbody tr:nth-child(even) { background: #f8fafc; }
  .c-no { width: 32px; text-align: center; }
  .c-urut { width: 64px; text-align: center; font-weight: 800; font-family: ui-monospace, monospace; color: #004D40; }
  .c-id { width: 76px; font-family: ui-monospace, monospace; font-size: 10px; }
  .c-nama { font-weight: 700; }
  .c-usia { width: 68px; }
  .c-jam { width: 74px; text-align: center; font-family: ui-monospace, monospace; }
  tfoot td { background: #ECF8F5; font-weight: 800; color: #004D40; border-top: 2px solid #004D40; }
  .sign-row { margin-top: 22px; display: flex; justify-content: flex-end; }
  .sign-box { width: 200px; text-align: center; font-size: 10.5px; }
  .sign-space { height: 48px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">LAPORAN PENERIMA BINGKISAN KHITAN MASSAL 2026</h1>
      <p class="sub">Pesantren Islam Internasional Al-Andalus Putri &amp; Pemdes Balekambang · Senin, 28 Desember 2026</p>
    </div>
    <div class="meta">Dicetak: ${escapeHtml(printedAt)} WIB</div>
  </div>

  <div class="summary">
    <div class="sum-box primary">
      <div class="sum-lbl">Total Penerima Bingkisan</div>
      <div class="sum-val">${claimedRecipients.length} Anak</div>
    </div>
    <div class="sum-box">
      <div class="sum-lbl">Total Peserta Hadir</div>
      <div class="sum-val">${counts.semua} Anak</div>
    </div>
    <div class="sum-box">
      <div class="sum-lbl">Selesai Belum Ambil</div>
      <div class="sum-val">${counts.siap} Anak</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th class="c-no">No</th>
        <th class="c-urut">No. Urut</th>
        <th class="c-id">ID Peserta</th>
        <th>Nama Anak</th>
        <th class="c-usia">Usia</th>
        <th>Nama Ayah / Wali</th>
        <th class="c-jam">Jam Ambil</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3">TOTAL PENERIMA BINGKISAN</td>
        <td colspan="4">${claimedRecipients.length} Anak</td>
      </tr>
    </tfoot>
  </table>

  <div class="sign-row">
    <div class="sign-box">
      <div>Koordinator Pembagian Bingkisan</div>
      <div class="sign-space"></div>
      <div>(...........................................)</div>
    </div>
  </div>
</body>
</html>`;

    const existing = document.getElementById('gift-report-print-frame');
    if (existing) existing.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'gift-report-print-frame';
    iframe.style.position = 'fixed';
    iframe.style.left = '-9999px';
    iframe.style.top = '0';
    iframe.style.width = '794px';
    iframe.style.height = '1px';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    let printed = false;
    iframe.onload = () => {
      if (printed) return;
      printed = true;
      window.setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          window.setTimeout(() => iframe.remove(), 60_000);
        }
      }, 60);
    };
    iframe.srcdoc = htmlDoc;
  };

  return (
    <div className="space-y-4">
      {/* Summary Cards for Gift Distribution Desk */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#A7F3D0] bg-gradient-to-br from-[#ECFDF5] to-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-[#064E3B]">Siap Ambil Bingkisan</p>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#004D40] text-[#F2C200]">
              <Gift className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-extrabold text-[#004D40] tabular-nums">
            {loading ? '—' : counts.siap}
          </p>
          <p className="mt-1 text-[11px] font-medium text-emerald-800">
            Sudah selesai khitan &amp; belum mengambil bingkisan
          </p>
        </div>

        <div className="rounded-2xl border border-teal-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-teal-900">Sudah Ambil Bingkisan</p>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <PackageCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-extrabold text-teal-700 tabular-nums">
            {loading ? '—' : counts.sudah}
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500">
            Sudah diserahkan &amp; tercentang admin
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-amber-900">Masih Proses / Antre Khitan</p>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Stethoscope className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-extrabold text-amber-700 tabular-nums">
            {loading ? '—' : counts.proses}
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500">
            Sudah hadir, menunggu giliran / sedang tindakan
          </p>
        </div>
      </section>

      {/* Report Export Bar: Total Gift Recipients (No. Urut & Nama) */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#CBE5DD] bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECF8F5] text-[#004D40]">
            <FileSpreadsheet className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-extrabold text-[#004D40] sm:text-sm">
              Laporan Penerima Bingkisan ({claimedRecipients.length} Anak)
            </p>
            <p className="text-[11px] text-slate-500">
              Berisi daftar lengkap No. Urut &amp; Nama penerima bingkisan beserta total jumlah
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrintGiftReport}
            disabled={claimedRecipients.length === 0}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#004D40] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#00382F] disabled:opacity-45 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5 text-[#F2C200]" />
            Cetak / PDF Laporan
          </button>

          <button
            type="button"
            onClick={handleExportGiftCsv}
            disabled={claimedRecipients.length === 0}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 transition-colors hover:bg-emerald-100 disabled:opacity-45 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-emerald-700" />
            Download Excel (CSV)
          </button>

          <button
            type="button"
            onClick={handleCopyGiftReportText}
            disabled={claimedRecipients.length === 0}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap"
          >
            <Copy className="h-3.5 w-3.5" />
            Salin Daftar
          </button>
        </div>
      </section>

      {/* Toolbar: Filter Tabs + Search */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
          {(
            [
              { key: 'siap', label: 'Siap Ambil', count: counts.siap },
              { key: 'sudah', label: 'Sudah Ambil', count: counts.sudah },
              { key: 'proses', label: 'Masih Proses', count: counts.proses },
              { key: 'semua', label: 'Semua Hadir', count: counts.semua },
            ] as const
          ).map((item) => {
            const active = filter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`min-h-[36px] shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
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

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari no. urut, nama anak, atau ayah..."
            className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F5132] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15"
          />
        </div>
      </div>

      {/* Participant Gift Checklist */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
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
              <div className="h-10 w-36 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <Gift className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-base font-bold text-slate-800">
            {filter === 'siap'
              ? 'Belum ada peserta siap ambil bingkisan'
              : filter === 'sudah'
                ? 'Belum ada bingkisan yang diserahkan'
                : presentParticipants.length === 0
                  ? 'Belum ada peserta yang check-in'
                  : 'Tidak ada data pada filter ini'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {filter === 'siap'
              ? 'Peserta otomatis muncul di sini segera setelah tim medis menekan tombol Selesai.'
              : 'Coba ubah filter atau kata kunci pencarian di atas.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((peserta) => {
            const gift = giftPickups[peserta.id];
            const claimed = Boolean(gift?.claimed);
            const isDone = peserta.statusTindakan === 'Selesai';
            const isUpdating = updatingId === peserta.id;
            const queueStr = formatQueueNumber(peserta.noUrut);
            const participantSession = resolveParticipantSession(peserta, sessionConfig);

            return (
              <article
                key={peserta.id}
                className={`flex flex-col gap-3.5 rounded-2xl border p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                  claimed
                    ? 'border-teal-200 bg-teal-50/35'
                    : isDone
                      ? 'border-emerald-300 bg-white shadow-xs'
                      : 'border-slate-200 bg-white/80'
                }`}
              >
                {/* Left: Queue Number + Participant Details */}
                <div className="flex items-start gap-3.5 sm:items-center">
                  <div
                    className={`flex h-14 min-w-[68px] shrink-0 flex-col items-center justify-center rounded-xl font-mono tabular-nums ${
                      claimed
                        ? 'bg-teal-100 text-teal-900'
                        : isDone
                          ? 'bg-[#004D40] text-[#F2C200]'
                          : 'bg-slate-200 text-slate-700'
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

                      {isDone ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Selesai Khitan
                        </span>
                      ) : peserta.statusTindakan === 'Sedang Ditangani' ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          <Stethoscope className="h-3 w-3" />
                          Sedang Ditangani
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          <Clock className="h-3 w-3" />
                          Menunggu Khitan
                        </span>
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
                    </div>
                  </div>
                </div>

                {/* Right: Admin Gift Check-off Controls */}
                <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3 sm:border-t-0 sm:pt-0">
                  {claimed ? (
                    <div className="flex w-full items-center justify-between gap-2.5 sm:w-auto sm:justify-end">
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-extrabold text-teal-900 sm:text-sm">
                        <PackageCheck className="h-4 w-4 text-teal-700" />
                        Sudah Ambil{gift?.jamAmbil ? ` · ${gift.jamAmbil} WIB` : ''}
                      </span>
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => handleToggleGift(peserta, false)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 whitespace-nowrap"
                      >
                        {isUpdating ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        Batalkan
                      </button>
                    </div>
                  ) : isDone ? (
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => handleToggleGift(peserta, true)}
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#004D40] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#00382F] disabled:opacity-60 sm:w-auto whitespace-nowrap"
                    >
                      {isUpdating ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#F2C200]" />
                      ) : (
                        <Gift className="h-4 w-4 text-[#F2C200]" />
                      )}
                      Centang Sudah Ambil
                    </button>
                  ) : (
                    <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-500 whitespace-nowrap">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      Menunggu Selesai Khitan
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
