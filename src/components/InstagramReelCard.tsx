import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Film } from 'lucide-react';
import { DOCUMENTATION_IG_REEL_EMBED_URL, DOCUMENTATION_IG_REEL_URL } from '../utils/helpers';

interface InstagramReelCardProps {
  compact?: boolean;
  defaultExpanded?: boolean;
}

export function InstagramReelCard({
  compact = false,
  defaultExpanded = false,
}: InstagramReelCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <section
      aria-label="Cuplikan Video Dokumentasi Khitanan"
      className={`overflow-hidden rounded-2xl border border-[#CBE5DD] bg-white ${
        compact ? 'p-3.5' : 'p-4 shadow-xs'
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white shadow-xs">
            <Film className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-extrabold text-[#004D40] sm:text-sm">
              Cuplikan Dokumentasi Khitanan (Instagram Reel)
            </h3>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
              Kilas balik momen kebersamaan &amp; khitanan massal di Pesantren Al-Andalus Putri
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-[#CBE5DD] bg-[#ECF8F5] px-3 py-1.5 text-xs font-bold text-[#004D40] transition-colors hover:bg-[#DCF3EC] whitespace-nowrap"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                Tutup Video
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                Putar Cuplikan
              </>
            )}
          </button>

          <a
            href={DOCUMENTATION_IG_REEL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl bg-[#004D40] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#00382F] whitespace-nowrap"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#F2C200]" />
            Buka Instagram
          </a>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <div className="mx-auto w-full max-w-[360px] overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            <iframe
              src={DOCUMENTATION_IG_REEL_EMBED_URL}
              title="Cuplikan Dokumentasi Khitanan Massal Instagram Reel"
              className="h-[520px] w-full border-0"
              allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
              allowFullScreen
              loading="lazy"
            />
          </div>
          <p className="mt-2 text-center text-[11px] text-slate-500">
            Jika video tidak tampil di browser HP tertentu, klik tombol{' '}
            <a
              href={DOCUMENTATION_IG_REEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#004D40] underline"
            >
              Buka Instagram
            </a>{' '}
            di atas.
          </p>
        </div>
      )}
    </section>
  );
}
