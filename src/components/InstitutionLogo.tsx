import React, { useState } from 'react';
import { LOGO_AL_ANDALUS, LOGO_KAB_BOGOR } from '../utils/helpers';

interface InstitutionLogoProps {
  variant: 'alandalus' | 'bogor';
  className?: string;
}

export function InstitutionLogo({ variant, className = 'h-12 w-auto' }: InstitutionLogoProps) {
  const [failed, setFailed] = useState(false);

  const src = variant === 'alandalus' ? LOGO_AL_ANDALUS : LOGO_KAB_BOGOR;
  const alt =
    variant === 'alandalus'
      ? 'Logo Pesantren Islam Internasional Al-Andalus Putri'
      : 'Logo Pemerintah Kabupaten Bogor';
  const fallbackText = variant === 'alandalus' ? 'AA' : 'KB';

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-bold text-[#0F5132] ${className}`}
        aria-label={alt}
      >
        {fallbackText}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      crossOrigin="anonymous"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-contain select-none ${className}`}
    />
  );
}
