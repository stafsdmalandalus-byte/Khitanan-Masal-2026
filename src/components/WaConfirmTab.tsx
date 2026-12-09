import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  Search,
  UserCheck,
} from 'lucide-react';
import { markWaSent } from '../api/dataService';
import type { Participant } from '../types';
import { buildWhatsappUrl, isWaSent, normalizeWaPhone } from '../utils/helpers';
import { ConfirmModal } from './ConfirmModal';
import { useToast } from './ToastProvider';

interface WaConfirmTabProps {
  participants: Participant[];
  loading: boolean;
  onUpdateLocalParticipant: (id: string, patch: Partial<Participant>) => void;
}

type WaFilter = 'semua' | 'belum' | 'terkirim';

export function WaConfirmTab({
  participants,
  loading,
  onUpdateLocalParticipant,
}: WaConfirmTabProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<WaFilter>('semua');
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [resendTarget, setResendTarget] = useState<Participant | null>(null);

  const counts = useMemo(() => {
    let terkirim = 0;
    for (const p of participants) {
      if (isWaSent(p.statusWa)) terkirim++;
    }
    return {
      semua: participants.length,
      terkirim,
      belum: participants.length - terkirim,
    };
  }, [participants]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return participants.filter((p) => {
      const sent = isWaSent(p.statusWa);
      if (filter === 'terkirim' && !sent) return false;
      if (filter === 'belum' && sent) return false;
      if (!q) return true;
      return (
        p.namaAnak.toLowerCase().includes(q) ||
        p.namaAyah.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.wa.toLowerCase().includes(q)
      );
    });
  }, [participants, search, filter]);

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

    const previousStatus = peserta.statusWa;
    const waUrl = buildWhatsappUrl(peserta);
    setSendingId(peserta.id);
    setResendTarget(null);

    // Open WhatsApp synchronously within the user click gesture so iOS Safari never blocks the tab
    openWhatsappTab(waUrl);
    onUpdateLocalParticipant(peserta.id, { statusWa: 'Terkirim' });

    try {
      await markWaSent(peserta.id);
      showToast({
        type: 'success',
        title: 'Konfirmasi WA ditandai terkirim',
        message: `Status konfirmasi ananda ${peserta.namaAnak} telah disimpan.`,
        actionLabel: 'Buka WhatsApp lagi',
        actionHref: waUrl,
      });
    } catch (err) {
      // Rollback local status if backend mark_sent failed
      onUpdateLocalParticipant(peserta.id, { statusWa: previousStatus });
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
    if (isWaSent(peserta.statusWa)) {
      setResendTarget(peserta);
    } else {
      executeSendWa(peserta);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar: Search & Segmented Filter */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama anak, nama ayah, atau ID peserta..."
            className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F5132] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/15"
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
          <p className="mt-3 text-base font-bold text-slate-800">Tidak ada peserta ditemukan</p>
          <p className="mt-1 text-sm text-slate-500">
            Coba ubah kata kunci pencarian atau pilih filter status konfirmasi lain.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-500">
                    <th className="px-4 py-3.5">ID</th>
                    <th className="px-4 py-3.5">Nama Anak</th>
                    <th className="px-4 py-3.5">Nama Ayah / Wali</th>
                    <th className="px-4 py-3.5">No. WhatsApp</th>
                    <th className="px-4 py-3.5">Sumber</th>
                    <th className="px-4 py-3.5">Status WA</th>
                    <th className="px-4 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((peserta) => {
                    const sent = isWaSent(peserta.statusWa);
                    const isSending = sendingId === peserta.id;
                    return (
                      <tr
                        key={peserta.id}
                        className="transition-colors hover:bg-slate-50/80"
                      >
                        <td className="px-4 py-3.5 font-mono text-xs font-bold text-[#064E3B] tabular-nums whitespace-nowrap">
                          {peserta.id}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-slate-900">
                          {peserta.namaAnak || '-'}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">{peserta.namaAyah || '-'}</td>
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {peserta.wa || '-'}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-medium text-slate-600 whitespace-nowrap">
                          {peserta.sumber}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {sent ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F5132]">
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
                                  ? 'bg-emerald-700 hover:bg-emerald-800'
                                  : 'bg-[#16A34A] hover:bg-[#15803D]'
                              }`}
                            >
                              {isSending ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <MessageCircle className="h-3.5 w-3.5" />
                              )}
                              {sent ? 'Kirim Ulang WA' : 'Kirim WA'}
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
              const sent = isWaSent(peserta.statusWa);
              const isSending = sendingId === peserta.id;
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
                        <span className="font-mono font-semibold text-[#064E3B] tabular-nums">
                          {peserta.id}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{peserta.sumber}</span>
                      </p>
                    </div>
                    {sent ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#0F5132]">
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

                  <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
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
                          ? 'bg-emerald-700 hover:bg-emerald-800'
                          : 'bg-[#16A34A] hover:bg-[#15803D]'
                      }`}
                    >
                      {isSending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <MessageCircle className="h-3.5 w-3.5" />
                      )}
                      {sent ? 'Kirim Ulang' : 'Kirim WA'}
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
        title="Kirim Ulang Konfirmasi WhatsApp?"
        description={
          resendTarget
            ? `Pesan konfirmasi untuk ananda ${resendTarget.namaAnak} (${resendTarget.id}) sebelumnya sudah berstatus Terkirim. Apakah Anda ingin mengirim ulang?`
            : ''
        }
        confirmLabel="Ya, Kirim Ulang WA"
        variant="primary"
        loading={Boolean(sendingId)}
        onCancel={() => setResendTarget(null)}
        onConfirm={() => {
          if (resendTarget) executeSendWa(resendTarget);
        }}
      />
    </div>
  );
}
