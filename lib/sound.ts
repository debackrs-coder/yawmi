import type { AppSettings } from './types';

let ctx: AudioContext | null = null;
let customAudio: HTMLAudioElement | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  return ctx;
}

function getCustomAudio(): HTMLAudioElement {
  if (!customAudio) {
    customAudio = new Audio();
    customAudio.preload = 'auto';
  }
  return customAudio;
}

/**
 * يفتح الصوت بعد أول تفاعل من المستخدم.
 * iOS لا يشغّل الصوت قبل لمسة أو نقرة، وبدون هذا لا يعمل الرنين.
 */
export function unlockAudio(settings?: AppSettings): void {
  if (typeof window === 'undefined') return;
  const audio = getContext();
  if (audio) {
    if (audio.state === 'suspended') void audio.resume();
    const buffer = audio.createBuffer(1, 1, 22_050);
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.start(0);
  }

  const url = settings?.customSound?.dataUrl;
  if (!url) return;
  const element = getCustomAudio();
  if (element.src !== url) element.src = url;
  element.muted = true;
  void element
    .play()
    .then(() => {
      element.pause();
      element.currentTime = 0;
      element.muted = false;
    })
    .catch(() => {
      element.muted = false;
    });
}

/** نغمة عند التنبيه: نغمة داخلية أو ملف من الهاتف. */
export function playSound(settings: AppSettings): void {
  const kind = settings.sound;
  if (kind === 'none') return;

  if (kind === 'custom') {
    const url = settings.customSound?.dataUrl;
    if (!url || typeof Audio === 'undefined') return;
    const element = getCustomAudio();
    if (element.src !== url) element.src = url;
    element.muted = false;
    element.currentTime = 0;
    void element.play().catch(() => {
      /* المتصفح قد يمنع الصوت قبل تفاعل المستخدم */
    });
    return;
  }

  const audio = getContext();
  if (!audio) return;
  if (audio.state === 'suspended') void audio.resume();

  const patterns: Record<Exclude<AppSettings['sound'], 'none' | 'custom'>, number[]> = {
    soft: [660, 880],
    bell: [880, 660, 880],
    chime: [523, 659, 784, 1046],
  };
  const notes = patterns[kind] ?? patterns.soft;
  const start = audio.currentTime;
  notes.forEach((freq, i) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, start + i * 0.18);
    gain.gain.linearRampToValueAtTime(0.14, start + i * 0.18 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + i * 0.18 + 0.3);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(start + i * 0.18);
    osc.stop(start + i * 0.18 + 0.32);
  });
}

/** يشغّل نغمة من الهاتف مباشرة لمعاينتها. */
export function previewCustomSound(dataUrl: string): void {
  if (typeof Audio === 'undefined') return;
  const element = getCustomAudio();
  if (element.src !== dataUrl) element.src = dataUrl;
  element.muted = false;
  element.currentTime = 0;
  void element.play().catch(() => {
    /* المتصفح قد يمنع الصوت قبل تفاعل المستخدم */
  });
}

export function stopSound(): void {
  if (!customAudio) return;
  customAudio.pause();
  customAudio.currentTime = 0;
}

export function vibrate(settings: AppSettings): void {
  if (!settings.vibration) return;
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  try {
    navigator.vibrate([120, 80, 120]);
  } catch {
    /* بعض المتصفحات تمنع الاهتزاز */
  }
}
