import React, { useState } from 'react';
import {
  LOGO_AL_ANDALUS,
  LOGO_DARUL_IMAN,
  LOGO_KAB_BOGOR,
  LOGO_KREATIF,
  LOGO_MARKAZ,
  LOGO_NUR_HIDAYAH,
  LOGO_YIAF,
} from '../utils/helpers';

export type LogoVariant =
  | 'daruliman'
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
  daruliman: {
    src: LOGO_DARUL_IMAN,
    alt: 'Logo Yayasan Darul Iman Wattaqwa',
    fallback: 'YDIW',
    needsDarkBg: false,
  },
  alandalus: {
    src: LOGO_AL_ANDALUS,
    alt: 'Logo Pesantren Islam Internasional Al-Andalus Putri',
    fallback: 'AA',
    needsDarkBg: false,
  },
  bogor: {
    src: LOGO_KAB_BOGOR,
    alt: 'Logo Pemerintah Desa Balekambang / Kabupaten Bogor',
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
    alt: 'Logo Markaz Bersama As-Sunnah',
    fallback: 'MKZ',
    needsDarkBg: true,
  },
  kreatif: {
    src: LOGO_KREATIF,
    alt: 'Logo Sedekah Kreatif',
    fallback: 'SK',
    needsDarkBg: true,
  },
};

/** Official ordered list of all 7 organizer & partner logos matching the official poster. */
export const ALL_LOGO_VARIANTS: LogoVariant[] = [
  'daruliman',
  'alandalus',
  'bogor',
  'yiaf',
  'nurhidayah',
  'markaz',
  'kreatif',
];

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
        className={`flex items-center justify-center rounded-lg border border-[#A7DDD0] bg-[#ECF8F5] px-2 py-1 text-[10px] font-bold text-[#004D40] ${className}`}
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

interface AllLogosStripProps {
  surface: 'light' | 'dark';
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

/**
 * Renders all 7 official logos aligned in a single clean horizontal row in official poster order
 * with automatic contrast framing. Uses explicit hex colors so html2canvas captures cleanly.
 */
export function AllLogosStrip({
  surface,
  size = 'sm',
  className = '',
}: AllLogosStripProps) {
  const boxClasses =
    size === 'xs'
      ? 'h-8 px-1.5 py-1'
      : size === 'md'
        ? 'h-11 px-2.5 py-1.5'
        : 'h-9 px-2 py-1';

  const imgClasses =
    size === 'xs'
      ? 'h-6 max-w-[56px]'
      : size === 'md'
        ? 'h-8 max-w-[88px]'
        : 'h-7 max-w-[74px]';

  return (
    <div className={`flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 ${className}`}>
      {ALL_LOGO_VARIANTS.map((variant) => {
        const meta = LOGO_REGISTRY[variant];
        const frameClass =
          surface === 'light'
            ? meta.needsDarkBg
              ? 'bg-[#004D40] border-[#004D40]'
              : 'bg-[#FFFFFF] border-[#CBE5DD]'
            : meta.needsDarkBg
              ? 'bg-[#00382F] border-[#0D6B5B]'
              : 'bg-[#FFFFFF] border-[#FFFFFF]';

        return (
          <div
            key={variant}
            title={meta.alt}
            className={`flex items-center justify-center rounded-lg border ${boxClasses} ${frameClass}`}
          >
            <InstitutionLogo variant={variant} className={`${imgClasses} w-auto`} />
          </div>
        );
      })}
    </div>
  );
}
