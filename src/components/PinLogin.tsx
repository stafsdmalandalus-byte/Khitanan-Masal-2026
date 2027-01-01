import React, { useState } from 'react';
import { Delete, ExternalLink, Film, Lock, ShieldCheck } from 'lucide-react';
import { DOCUMENTATION_IG_REEL_URL } from '../utils/helpers';
import { AllLogosStrip } from './InstitutionLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface PinLoginProps {
  onSuccess: () => void;
}

const DEFAULT_PIN = '2812';
export const ADMIN_SESSION_KEY = 'khitan_massal_2026_admin_auth';

export function PinLogin({ onSuccess }: PinLoginProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const verifyPin = (candidate: string) => {
    if (candidate === DEFAULT_PIN) {
      sessionStorage.setItem(ADMIN_SESSION_KEY, 'true');
      setError(null);
      onSuccess();
    } else {
      setError('PIN salah. Silakan masukkan 4 digit PIN panitia.');
      setPin('');
    }
  };

  const handleDigit = (digit: string) => {
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError(null);
    if (next.length === 4) {
      window.setTimeout(() => verifyPin(next), 120);
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
    setError(null);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = e.target.value.replace(/\D/g, '').slice(0, 4);
    setPin(cleaned);
    setError(null);
    if (cleaned.length === 4) {
      window.setTimeout(() => verifyPin(cleaned), 120);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    verifyPin(pin);
  };

  return (
    <main className="poster-canvas-bg flex min-h-screen flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#CBE5DD] bg-white shadow-[0_14px_36px_rgba(0,77,64,0.10)]">
        <div className="flex h-1.5 w-full">
          <div className="h-full w-3/4 bg-[#004D40]" />
          <div className="h-full w-1/4 bg-[#F2C200]" />
        </div>

        <div className="p-6 sm:p-8">
          {/* Focused Title + Unified 7-Logo Row */}
          <div className="text-center">
            <h1 className="text-xl font-extrabold tracking-tight text-[#004D40]">
              Panel Panitia Khitan Massal 2026
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Pesantren Islam Internasional Al-Andalus Putri · Bekerja sama dengan Pemdes Balekambang &amp; Mitra
            </p>
          </div>

          <div className="poster-strip-bg mt-4 rounded-xl border border-[#CBE5DD]/80 px-2 py-2.5">
            <AllLogosStrip surface="light" size="xs" />
          </div>

          <form onSubmit={handleSubmit} className="mt-6">
            <label
              htmlFor="committee-pin"
              className="flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600"
            >
              <Lock className="h-3.5 w-3.5 text-[#0F5132]" />
              Masukkan 4 Digit PIN Akses Panitia
            </label>

            {/* Visual 4-dot PIN indicator + accessible input */}
            <div className="relative mt-3 flex justify-center gap-3">
              {[0, 1, 2, 3].map((idx) => {
                const filled = idx < pin.length;
                return (
                  <div
                    key={idx}
                    className={`flex h-13 w-13 items-center justify-center rounded-xl border-2 font-mono text-2xl font-bold transition-colors ${
                      error
                        ? 'border-red-300 bg-red-50/40 text-red-700'
                        : filled
                          ? 'border-[#0F5132] bg-emerald-50/60 text-[#064E3B]'
                          : 'border-slate-200 bg-slate-50 text-slate-400'
                    }`}
                  >
                    {filled ? '•' : ''}
                  </div>
                );
              })}
              <input
                id="committee-pin"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={pin}
                onChange={handleInputChange}
                aria-label="PIN Panitia 4 digit"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </div>

            {error && (
              <p className="mt-3 text-center text-xs font-semibold text-red-600" role="alert">
                {error}
              </p>
            )}

            {/* Mobile-Friendly Touch Keypad */}
            <div className="mt-6 grid grid-cols-3 gap-2.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleDigit(digit)}
                  className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-white font-mono text-lg font-bold text-slate-800 transition-colors hover:border-emerald-300 hover:bg-emerald-50/50 active:bg-emerald-100/60"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPin('');
                  setError(null);
                }}
                className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => handleDigit('0')}
                className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-white font-mono text-lg font-bold text-slate-800 transition-colors hover:border-emerald-300 hover:bg-emerald-50/50 active:bg-emerald-100/60"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                aria-label="Hapus digit terakhir"
                className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100"
              >
                <Delete className="h-5 w-5" />
              </button>
            </div>

            <button
              type="submit"
              disabled={pin.length < 4}
              className="mt-5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#004D40] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#00382F] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4 text-[#F2C200]" />
              Masuk Dashboard Panitia
            </button>
          </form>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <PWAInstallButton />
        <a
          href={DOCUMENTATION_IG_REEL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#CBE5DD] bg-white px-3.5 py-2 text-xs font-bold text-[#004D40] shadow-2xs transition-colors hover:bg-[#ECF8F5]"
        >
          <Film className="h-3.5 w-3.5 text-[#DD2A7B]" />
          <span>Cuplikan Dokumentasi (Reel IG)</span>
          <ExternalLink className="h-3 w-3 opacity-70" />
        </a>
      </div>

      <p className="mt-4 text-center text-xs text-slate-400">
        Khusus Panitia Resmi · Pesantren Islam Internasional Al-Andalus Putri &amp; Pemdes Balekambang
      </p>
    </main>
  );
}
