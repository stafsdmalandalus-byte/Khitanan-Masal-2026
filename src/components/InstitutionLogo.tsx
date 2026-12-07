import React, { useState } from 'react';
import {
  LOGO_AL_ANDALUS,
  LOGO_KAB_BOGOR,
  LOGO_KREATIF,
  LOGO_MARKAZ,
  LOGO_NUR_HIDAYAH,
  LOGO_YIAF,
} from '../utils/helpers';

export type LogoVariant =
  | 'alandalus'
  | 'bogor'
  | 'yiaf'
  | 'nurhidayah'
  | 'markaz'
  | 'kreatif';

interface LogoMeta {
  src: string;
  alt: string;
  fallback: string;
  needsDarkBg: boolean;
}

export const LOGO_REGISTRY: Record<LogoVariant, LogoMeta> = {
  alandalus: {
    src: LOGO_AL_ANDALUS,
    alt: 'Logo Pesantren Islam Internasional Al-Andalus Putri',
    fallback: 'AA',
    needsDarkBg: false,
  },
  bogor: {
    src: LOGO_KAB_BOGOR,
    alt: 'Logo Pemerintah Kabupaten Bogor',
    fallback: 'KB',
    needsDarkBg: false,
  },
  yiaf: {
    src: LOGO_YIAF,
    alt: 'Logo Yayasan Islam Al-Furqon Magelang',
    fallback: 'YIAF',
    needsDarkBg: false,
  },
  nurhidayah: {
    src: LOGO_NUR_HIDAYAH,
    alt: 'Logo Rumah Sakit Syariah Nur Hidayah Yogyakarta',
    fallback: 'RSNH',
    needsDarkBg: false,
  },
  markaz: {
    src: LOGO_MARKAZ,
    alt: 'Logo Markaz',
    fallback: 'MKZ',
    needsDarkBg: true,
  },
  kreatif: {
    src: LOGO_KREATIF,
    alt: 'Logo Kreatif',
    fallback: 'KRF',
    needsDarkBg: true,
  },
};

export const PARTNER_LOGO_VARIANTS: LogoVariant[] = [
  'yiaf',
  'nurhidayah',
  'markaz',
  'kreatif',
];

interface InstitutionLogoProps {
  variant: LogoVariant;
  className?: string;
}

export function InstitutionLogo({ variant, className = 'h-12 w-auto' }: InstitutionLogoProps) {
  const [failed, setFailed] = useState(false);
  const meta = LOGO_REGISTRY[variant];

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-1 text-[10px] font-bold text-[#0F5132] ${className}`}
        aria-label={meta.alt}
      >
        {meta.fallback}
      </div>
    );
  }

  return (
    <img
      src={meta.src}
      alt={meta.alt}
      crossOrigin="anonymous"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-contain select-none ${className}`}
    />
  );
}

interface PartnerLogosStripProps {
  surface: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  showCaption?: boolean;
  className?: string;
}

/**
 * Renders the 4 partner logos (YIAF, RS Nur Hidayah, Markaz, Kreatif) with automatic
 * contrast framing so light-text logos stay crisp on white cards and dark-text logos
 * stay crisp on dark emerald headers. Uses pure hex colors for html2canvas safety.
 */
export function PartnerLogosStrip({
  surface,
  size = 'md',
  showCaption = false,
  className = '',
}: PartnerLogosStripProps) {
  const boxHeights =
    size === 'sm'
      ? 'h-8 px-2 py-1'
      : size === 'lg'
        ? 'h-12 px-3 py-1.5'
        : 'h-10 px-2.5 py-1.5';

  const imgHeights =
    size === 'sm'
      ? 'h-6 max-w-[78px]'
      : size === 'lg'
        ? 'h-9 max-w-[118px]'
        : 'h-7 max-w-[96px]';

  return (
    <div className={`flex flex-col items-center ${className}`}>
      {showCaption && (
        <p
          className={`mb-2 text-[9.5px] font-semibold tracking-wider uppercase ${
            surface === 'dark' ? 'text-[#A7F3D0]' : 'text-[#64748B]'
          }`}
        >
          Bekerja Sama &amp; Didukung Oleh
        </p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
        {PARTNER_LOGO_VARIANTS.map((variant) => {
          const meta = LOGO_REGISTRY[variant];
          const frameClass =
            surface === 'light'
              ? meta.needsDarkBg
                ? 'bg-[#064E3B] border-[#064E3B]'
                : 'bg-[#FFFFFF] border-[#E2E8F0]'
              : meta.needsDarkBg
                ? 'bg-[#043927] border-[#0F5132]'
                : 'bg-[#FFFFFF] border-[#FFFFFF]';

          return (
            <div
              key={variant}
              title={meta.alt}
              className={`flex items-center justify-center rounded-lg border ${boxHeights} ${frameClass}`}
            >
              <InstitutionLogo variant={variant} className={`${imgHeights} w-auto`} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
