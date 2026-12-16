import { LiveAnnouncer } from '@angular/cdk/a11y';
import { inject, Injectable } from '@angular/core';

interface Tone {
  readonly hz: number;
  readonly ms: number;
}

const ACCEPTED: readonly Tone[] = [{ hz: 880, ms: 80 }];
const REFUSED: readonly Tone[] = [
  { hz: 220, ms: 180 },
  { hz: 220, ms: 180 },
];
const TONE_GAP_MS = 80;
const TONE_GAIN = 0.2;
const REFUSED_VIBRATION: readonly number[] = [80, 60, 80];

/**
 * **Dire une lecture sans qu'on regarde l'écran** : un bip aigu pour une
 * lecture prise, deux graves pour un code à reprendre, et une annonce aux
 * lecteurs d'écran.
 *
 * Le son part **toujours**. `GestureFeedback` se tait dès que le navigateur
 * dit savoir vibrer, ce que Chrome dit aussi sur un poste fixe sans vibreur
 * (vérifié le 2026-12-15) : au dépôt, l'alerte serait muette.
 */
@Injectable({ providedIn: 'root' })
export class ScanSignal {
  private readonly announcer = inject(LiveAnnouncer);
  private audio: AudioContext | null = null;

  /** `quiet` : la lecture a déjà sonné, on ne fait que préciser. */
  accepted(message: string, quiet = false): void {
    if (!quiet) {
      this.beep(ACCEPTED);
    }
    void this.announcer.announce(message, 'polite');
  }

  refused(message: string): void {
    this.beep(REFUSED);
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate([...REFUSED_VIBRATION]);
    }
    void this.announcer.announce(message, 'assertive');
  }

  private beep(tones: readonly Tone[]): void {
    if (typeof AudioContext === 'undefined') {
      return;
    }
    try {
      this.audio ??= new AudioContext();
      const context = this.audio;
      // Un poste resté en veille suspend le son ; il repart au geste.
      void context.resume();
      let at = context.currentTime;
      for (const tone of tones) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = tone.hz;
        gain.gain.value = TONE_GAIN;
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(at);
        oscillator.stop(at + tone.ms / 1000);
        at += (tone.ms + TONE_GAP_MS) / 1000;
      }
    } catch {
      // Son refusé par le navigateur : le texte, la couleur et l'annonce restent.
    }
  }
}
