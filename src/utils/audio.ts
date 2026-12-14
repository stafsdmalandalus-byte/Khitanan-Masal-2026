// Lightweight Web Audio API sound cues & sequential Indonesian SpeechSynthesis announcer

export interface QueueCallAnnouncement {
  noUrut: string;
  namaAnak: string;
}

export type VoiceGenderHint = 'male' | 'female' | 'neutral';
export type SpeechToneMode = 'male-prefer' | 'default';

export interface VoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  genderHint: VoiceGenderHint;
}

export interface SpeechSettings {
  voiceURI: string; // '' = otomatis (utamakan suara pria)
  toneMode: SpeechToneMode;
}

const SPEECH_SETTINGS_KEY = 'khitan_tv_speech_settings_v1';

const MALE_VOICE_RE = /\b(ardi|andika|budi|dimas|farhan|male|pria|laki|man)\b|id-id-x-idd|id-id-x-idf/i;
const FEMALE_VOICE_RE =
  /\b(gadis|damayanti|siti|female|wanita|perempuan|woman)\b|id-id-x-idc|id-id-x-ide|google bahasa indonesia/i;

let sharedAudioCtx: AudioContext | null = null;
const speechQueue: QueueCallAnnouncement[] = [];
let isSpeakingQueue = false;
let speechSafetyTimer: number | null = null;
let voicesInitialized = false;
const voiceListeners = new Set<() => void>();

function notifyVoiceListeners(): void {
  for (const listener of voiceListeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

export function getSpeechSettings(): SpeechSettings {
  try {
    const raw = localStorage.getItem(SPEECH_SETTINGS_KEY);
    if (!raw) return { voiceURI: '', toneMode: 'male-prefer' };
    const parsed = JSON.parse(raw) as Partial<SpeechSettings>;
    return {
      voiceURI: typeof parsed.voiceURI === 'string' ? parsed.voiceURI : '',
      toneMode: parsed.toneMode === 'default' ? 'default' : 'male-prefer',
    };
  } catch {
    return { voiceURI: '', toneMode: 'male-prefer' };
  }
}

export function saveSpeechSettings(next: SpeechSettings): void {
  try {
    localStorage.setItem(SPEECH_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function classifyVoiceGender(voice: SpeechSynthesisVoice): VoiceGenderHint {
  const signature = `${voice.name} ${voice.voiceURI}`;
  if (MALE_VOICE_RE.test(signature)) return 'male';
  if (FEMALE_VOICE_RE.test(signature)) return 'female';
  return 'neutral';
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
      notifyVoiceListeners();
    });
  }
  window.speechSynthesis.getVoices();
}

export function subscribeVoicesChanged(listener: () => void): () => void {
  warmupVoices();
  voiceListeners.add(listener);
  return () => {
    voiceListeners.delete(listener);
  };
}

export function getAvailableIndonesianVoices(): VoiceOption[] {
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return [];
  const voices = window.speechSynthesis.getVoices();
  const idVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('id'));
  const mapped: VoiceOption[] = idVoices.map((v) => ({
    voiceURI: v.voiceURI,
    name: v.name,
    lang: v.lang,
    localService: v.localService,
    genderHint: classifyVoiceGender(v),
  }));

  // Sort: male voices first, then neutral, then female
  const weight: Record<VoiceGenderHint, number> = { male: 0, neutral: 1, female: 2 };
  return mapped.sort((a, b) => weight[a.genderHint] - weight[b.genderHint]);
}

function pickIndonesianVoice(settings: SpeechSettings): {
  voice: SpeechSynthesisVoice | undefined;
  genderHint: VoiceGenderHint;
} {
  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
    return { voice: undefined, genderHint: 'neutral' };
  }

  const voices = window.speechSynthesis.getVoices();
  if (settings.voiceURI) {
    const chosen = voices.find((v) => v.voiceURI === settings.voiceURI);
    if (chosen) {
      return { voice: chosen, genderHint: classifyVoiceGender(chosen) };
    }
  }

  const idVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('id'));
  const maleVoice = idVoices.find((v) => classifyVoiceGender(v) === 'male');
  if (maleVoice) return { voice: maleVoice, genderHint: 'male' };

  const neutralVoice = idVoices.find((v) => classifyVoiceGender(v) === 'neutral');
  if (neutralVoice) return { voice: neutralVoice, genderHint: 'neutral' };

  const exactId = idVoices.find((v) => v.lang.toLowerCase() === 'id-id') || idVoices[0];
  if (exactId) return { voice: exactId, genderHint: classifyVoiceGender(exactId) };

  return { voice: undefined, genderHint: 'neutral' };
}

function computeSpeechPitch(
  settings: SpeechSettings,
  pickedGender: VoiceGenderHint
): number {
  if (settings.toneMode === 'default') return 1.0;
  // Native male voices (e.g. Microsoft Ardi) already sound natural at ~0.98
  if (pickedGender === 'male') return 0.98;
  // Lower pitch when falling back to neutral/female browser voices
  return 0.72;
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

  const settings = getSpeechSettings();
  const { voice, genderHint } = pickIndonesianVoice(settings);

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice?.lang || 'id-ID';
  utterance.rate = 0.92;
  utterance.pitch = computeSpeechPitch(settings, genderHint);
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

/** Plays a sample callout immediately using the active voice & tone settings. */
export function testMonitorAnnouncement(): void {
  stopAllAnnouncements();
  warmupVoices();
  playMonitorChime();

  if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return;
  window.setTimeout(() => {
    try {
      speakUtteranceText(
        'Perhatian. Nomor urut 1, ananda Ahmad Fauzan, silakan menuju ruang tindakan.'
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
      let settled = false;
      const doneOnce = () => {
        if (settled) return;
        settled = true;
        advanceNext();
      };

      // Safety fallback in case a Smart TV browser never fires onend
      speechSafetyTimer = window.setTimeout(doneOnce, 9000);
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
