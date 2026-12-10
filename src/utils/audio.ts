// Lightweight Web Audio API sound cues & sequential Indonesian SpeechSynthesis announcer

export interface QueueCallAnnouncement {
  noUrut: string;
  namaAnak: string;
}

let sharedAudioCtx: AudioContext | null = null;
const speechQueue: QueueCallAnnouncement[] = [];
let isSpeakingQueue = false;
let speechSafetyTimer: number | null = null;
let voicesInitialized = false;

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

function pickIndonesianVoice(): SpeechSynthesisVoice | undefined {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang.toLowerCase() === 'id-id' && /google|female|wanita/i.test(v.name)) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('id'))
  );
}

/** Warm up SpeechSynthesis voice list asynchronously (needed in Chromium/Smart TVs). */
export function warmupVoices(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || voicesInitialized) return;
  voicesInitialized = true;
  window.speechSynthesis.getVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', () => {
    window.speechSynthesis.getVoices();
  });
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

/**
 * Unlock browser audio & speech synthesis inside a direct user click gesture on Live Monitor TV.
 */
export function unlockMonitorAudio(): void {
  warmupVoices();
  playMonitorChime();

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance('Suara panggilan antrean aktif.');
    utterance.lang = 'id-ID';
    utterance.rate = 0.96;
    utterance.pitch = 1.0;
    const idVoice = pickIndonesianVoice();
    if (idVoice) utterance.voice = idVoice;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore TTS unlock failures
  }
}

export function stopAllAnnouncements(): void {
  speechQueue.length = 0;
  isSpeakingQueue = false;
  if (speechSafetyTimer !== null) {
    window.clearTimeout(speechSafetyTimer);
    speechSafetyTimer = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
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
    }, 350);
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
    ? `Perhatian. Nomor urut ${spokenNumber}, ananda ${cleanName}, silakan menuju ruang tindakan.`
    : `Perhatian. Nomor urut ${spokenNumber}, silakan menuju ruang tindakan.`;

  // Wait 650ms after chime so Ding-Dong finishes clearly before voice starts
  window.setTimeout(() => {
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'id-ID';
      utterance.rate = 0.92;
      utterance.pitch = 1.0;

      const idVoice = pickIndonesianVoice();
      if (idVoice) {
        utterance.voice = idVoice;
      }

      let settled = false;
      const doneOnce = () => {
        if (settled) return;
        settled = true;
        advanceNext();
      };

      utterance.onend = doneOnce;
      utterance.onerror = doneOnce;

      // Safety fallback in case a Smart TV browser never fires onend
      speechSafetyTimer = window.setTimeout(doneOnce, 9000);
      window.speechSynthesis.speak(utterance);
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
