import { Injectable } from '@angular/core';

import type { VerdictLevel } from '../data/judge';

interface Tone {
  readonly hertz: number;
  readonly seconds: number;
  /** Le silence qui suit. */
  readonly rest?: number;
}

/** Deux notes qui montent, deux égales, une grave qui dure : elles se distinguent sans regarder. */
const TONES: Readonly<Record<VerdictLevel, readonly Tone[]>> = {
  enter: [
    { hertz: 880, seconds: 0.09 },
    { hertz: 1320, seconds: 0.14 },
  ],
  check: [
    { hertz: 660, seconds: 0.12, rest: 0.08 },
    { hertz: 660, seconds: 0.12 },
  ],
  refuse: [
    { hertz: 220, seconds: 0.22 },
    { hertz: 165, seconds: 0.38 },
  ],
};
const VIBRATIONS: Readonly<Record<VerdictLevel, number[]>> = {
  enter: [80],
  check: [120, 80, 120],
  refuse: [250, 100, 250],
};
const VOLUME = 0.35;

/**
 * Le son, la vibration et l'écran allumé. Tous facultatifs : le résultat se
 * comprend sans eux, et un iPhone ne vibre pas.
 */
@Injectable({ providedIn: 'root' })
export class DeviceSignals {
  private audio: AudioContext | null = null;
  private wake: WakeLockSentinel | null = null;

  /** À appeler dans un geste : sans lui, le navigateur garde le son muet. */
  async unlock(): Promise<void> {
    try {
      this.audio ??= new AudioContext();
      await this.audio.resume();
    } catch {
      this.audio = null;
    }
  }

  say(what: VerdictLevel): void {
    if ('vibrate' in navigator) {
      navigator.vibrate(VIBRATIONS[what]);
    }
    const { audio } = this;
    if (audio === null) {
      return;
    }
    // iOS suspend le son d'une page passée en arrière-plan, et ne le rend pas seul.
    if (audio.state !== 'running') {
      void audio.resume().catch(() => undefined);
    }
    let at = audio.currentTime;
    for (const { hertz, seconds, rest = 0 } of TONES[what]) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.frequency.value = hertz;
      gain.gain.setValueAtTime(VOLUME, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + seconds);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(at);
      at += seconds;
      oscillator.stop(at);
      at += rest;
    }
  }

  /** L'écran reste allumé ; le système le reprend dès que la page se cache. */
  async stayAwake(): Promise<void> {
    if (!('wakeLock' in navigator) || (this.wake !== null && !this.wake.released)) {
      return;
    }
    try {
      this.wake = await navigator.wakeLock.request('screen');
    } catch {
      this.wake = null;
    }
  }

  async mayRest(): Promise<void> {
    await this.wake?.release();
    this.wake = null;
  }
}
