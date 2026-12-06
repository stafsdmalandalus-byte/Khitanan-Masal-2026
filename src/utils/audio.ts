// Lightweight Web Audio API sound cues & Indonesian SpeechSynthesis announcements

let sharedAudioCtx: AudioContext | null = null;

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

/** Announce newly called queue number in Indonesian after chime. */
export function announceQueueCall(noUrutDisplay: string, namaAnak: string): void {
  playMonitorChime();

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  try {
    const numericNum = parseInt(noUrutDisplay.replace(/\D/g, ''), 10);
    const spokenNumber = Number.isFinite(numericNum) ? String(numericNum) : noUrutDisplay;
    const text = `Perhatian. Nomor urut ${spokenNumber}, ananda ${namaAnak}, silakan menuju ruang tindakan.`;

    window.setTimeout(() => {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'id-ID';
        utterance.rate = 0.94;
        utterance.pitch = 1.0;

        const voices = window.speechSynthesis.getVoices();
        const idVoice = voices.find((v) => v.lang.toLowerCase().startsWith('id'));
        if (idVoice) {
          utterance.voice = idVoice;
        }
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore TTS failures on TV browsers
      }
    }, 650);
  } catch {
    // Ignore TTS errors
  }
}
