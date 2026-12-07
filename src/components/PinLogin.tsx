import React, { useState } from 'react';
import { Delete, Lock, ShieldCheck } from 'lucide-react';
import { InstitutionLogo, PartnerLogosStrip } from './InstitutionLogo';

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
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 py-8">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex h-1.5 w-full">
          <div className="h-full w-3/4 bg-[#0F5132]" />
          <div className="h-full w-1/4 bg-[#D97706]" />
        </div>

        <div className="p-6 sm:p-8">
          {/* Dual Institution Logos + 4 Partner Logos */}
          <div className="flex items-center justify-center gap-5">
            <InstitutionLogo variant="alandalus" className="h-14 w-14" />
            <div className="h-10 w-px bg-slate-200" />
            <InstitutionLogo variant="bogor" className="h-14 w-14" />
          </div>

          <div className="mt-3.5 border-y border-slate-100 py-3">
            <PartnerLogosStrip surface="light" size="sm" />
          </div>

          <div className="mt-5 text-center">
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              Panel Panitia Khitan Massal 2026
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Pesantren Islam Internasional Al-Andalus Putri · 28 Desember 2026
            </p>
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
              className="mt-5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F5132] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#064E3B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              Masuk Dashboard Panitia
            </button>
          </form>
        </div>
      </div>

      <p className="mt-6 text-center text-xs text-slate-400">
        Khusus Panitia Resmi · Pesantren Islam Internasional Al-Andalus Putri &amp; Pemdes
        Balekambang
      </p>
    </main>
  );
}
