// Lightweight Web Audio API sound cues & sequential Indonesian SpeechSynthesis announcer

export interface QueueCallAnnouncement {
  noUrut: string;
  namaAnak: string;
}

export const DEFAULT_SPEECH_RATE = 0.78;
export const MIN_SPEECH_RATE = 0.55;
export const MAX_SPEECH_RATE = 1.1;

const SPEECH_RATE_STORAGE_KEY = 'khitan_tv_speech_rate_v1';
const MALE_VOICE_RE = /\b(ardi|andika|budi|dimas|farhan|male|pria|laki|man)\b|id-id-x-idd|id-id-x-idf/i;

let sharedAudioCtx: AudioContext | null = null;
const speechQueue: QueueCallAnnouncement[] = [];
let isSpeakingQueue = false;
let speechSafetyTimer: number | null = null;
let voicesInitialized = false;

export function clampSpeechRate(rate: number): number {
  if (!Number.isFinite(rate)) return DEFAULT_SPEECH_RATE;
  return Math.round(Math.min(MAX_SPEECH_RATE, Math.max(MIN_SPEECH_RATE, rate)) * 100) / 100;
}

export function getSpeechRate(): number {
  try {
    const raw = localStorage.getItem(SPEECH_RATE_STORAGE_KEY);
    if (!raw) return DEFAULT_SPEECH_RATE;
    return clampSpeechRate(parseFloat(raw));
  } catch {
    return DEFAULT_SPEECH_RATE;
  }
}

export function saveSpeechRate(rate: number): number {
  const safe = clampSpeechRate(rate);
  try {
    localStorage.setItem(SPEECH_RATE_STORAGE_KEY, String(safe));
  } catch {
    // ignore storage errors
  }
  return safe;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/** Warm up SpeechSynthesis voice list asynchronously (needed in Chromium/Smart TVs). */
export function warmupVoices(): void {
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return;
  if (!voicesInitialized) {
    voicesInitialized = true;
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      window.speechSynthesis.getVoices();
    });
  }
  window.speechSynthesis.getVoices();
}

function pickIndonesianVoice(): SpeechSynthesisVoice | undefined {
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
    return undefined;
  }
  const voices = window.speechSynthesis.getVoices();
  const idVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('id'));
  if (idVoices.length === 0) return undefined;

  // Automatically prefer male Indonesian voices when available (e.g. Microsoft Ardi on Edge),
  // otherwise Google Bahasa Indonesia or default Indonesian voice.
  return (
    idVoices.find((v) => MALE_VOICE_RE.test(`${v.name} ${v.voiceURI}`)) ||
    idVoices.find((v) => v.lang.toLowerCase() === 'id-id' && /google/i.test(v.name)) ||
    idVoices.find((v) => v.lang.toLowerCase() === 'id-id') ||
    idVoices[0]
  );
}

/** Short crisp confirmation beep when QR scanner detects a participant code. */
export function playScanBeep(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, now); // C6
    osc.frequency.setValueAtTime(1318.5, now + 0.07); // E6

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.22, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.2);
  } catch {
    // Ignore audio errors on restricted devices
  }
}

/** Gentle 2-tone waiting-room chime (Ding-Dong) for Live Monitor TV. */
export function playMonitorChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes = [
      { freq: 659.25, start: 0, dur: 0.32 }, // E5
      { freq: 523.25, start: 0.26, dur: 0.55 }, // C5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.28, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.02);
    }
  } catch {
    // Ignore audio errors
  }
}

function speakUtteranceText(text: string, onDone?: () => void): void {
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
    onDone?.();
    return;
  }

  const voice = pickIndonesianVoice();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice?.lang || 'id-ID';
  utterance.rate = getSpeechRate();
  utterance.pitch = 1.0;
  if (voice) utterance.voice = voice;

  if (onDone) {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      onDone();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
  }

  window.speechSynthesis.speak(utterance);
}

/**
 * Unlock browser audio & speech synthesis inside a direct user click gesture on Live Monitor TV.
 */
export function unlockMonitorAudio(): void {
  warmupVoices();
  playMonitorChime();

  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return;
  try {
    window.speechSynthesis.cancel();
    speakUtteranceText('Suara panggilan antrean aktif.');
  } catch {
    // Ignore TTS unlock failures
  }
}

/** Plays a sample callout immediately using the configured speech speed. */
export function testMonitorAnnouncement(): void {
  stopAllAnnouncements();
  warmupVoices();
  playMonitorChime();

  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return;
  window.setTimeout(() => {
    try {
      speakUtteranceText(
        'Perhatian. Nomor urut 1. Ananda Ahmad Fauzan, silakan menuju ruang tindakan.'
      );
    } catch {
      // ignore
    }
  }, 650);
}

export function stopAllAnnouncements(): void {
  speechQueue.length = 0;
  isSpeakingQueue = false;
  if (speechSafetyTimer !== null) {
    window.clearTimeout(speechSafetyTimer);
    speechSafetyTimer = null;
  }
  if (typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function processSpeechQueue(): void {
  if (isSpeakingQueue) return;
  const next = speechQueue.shift();
  if (!next) return;

  isSpeakingQueue = true;
  playMonitorChime();

  const advanceNext = () => {
    if (speechSafetyTimer !== null) {
      window.clearTimeout(speechSafetyTimer);
      speechSafetyTimer = null;
    }
    isSpeakingQueue = false;
    window.setTimeout(() => {
      processSpeechQueue();
    }, 400);
  };

  if (typeof window === 'undefined') return;
  if (typeof window.speechSynthesis === 'undefined') {
    speechSafetyTimer = window.setTimeout(advanceNext, 1600);
    return;
  }

  const numericNum = parseInt(next.noUrut.replace(/\D/g, ''), 10);
  const spokenNumber = Number.isFinite(numericNum) ? String(numericNum) : next.noUrut;
  const cleanName = (next.namaAnak || '').trim();
  const text = cleanName
    ? `Perhatian. Nomor urut ${spokenNumber}. Ananda ${cleanName}, silakan menuju ruang tindakan.`
    : `Perhatian. Nomor urut ${spokenNumber}. Silakan menuju ruang tindakan.`;

  // Wait 650ms after chime so Ding-Dong finishes clearly before voice starts
  window.setTimeout(() => {
    try {
      let settled = false;
      const doneOnce = () => {
        if (settled) return;
        settled = true;
        advanceNext();
      };

      // Generous safety fallback so slower speed rates are never clipped
      speechSafetyTimer = window.setTimeout(doneOnce, 13000);
      speakUtteranceText(text, doneOnce);
    } catch {
      advanceNext();
    }
  }, 650);
}

/**
 * Queue one or more participant callouts sequentially so announcements never cut each other off
 * when multiple treatment rooms become ready together.
 */
export function enqueueQueueCalls(items: QueueCallAnnouncement[]): void {
  if (items.length === 0) return;
  warmupVoices();
  for (const item of items) {
    speechQueue.push(item);
  }
  processSpeechQueue();
}

/** Single-item helper kept for convenience. */
export function announceQueueCall(noUrutDisplay: string, namaAnak: string): void {
  enqueueQueueCalls([{ noUrut: noUrutDisplay, namaAnak }]);
}
