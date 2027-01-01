import { Component, DestroyRef, effect, inject, input, output, signal } from '@angular/core';

const SECOND_MS = 1000;
const MINUTE_S = 60;

/**
 * Le temps qui reste. Il part de l'heure de l'API et avance avec un compteur
 * qui ne recule pas : une horloge de téléphone fausse n'y change rien.
 */
@Component({
  selector: 'app-countdown',
  template: `<span role="timer">{{ label() }}</span>`,
  styles: `
    span {
      display: inline-block;
      padding: var(--fold-space-xs) var(--fold-space-md);
      border-radius: var(--fold-radius-pill);
      background: var(--site-highlight);
      color: var(--site-on-highlight);
      font-variant-numeric: tabular-nums;
      font-weight: var(--fold-weight-extrabold);
    }
  `,
})
export class Countdown {
  /** L'heure de la lecture, puis l'échéance, toutes deux de l'API. */
  readonly from = input.required<string>();
  readonly until = input.required<string>();
  readonly over = output();

  protected readonly label = signal('');
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    effect(() => {
      const left = new Date(this.until()).getTime() - new Date(this.from()).getTime();
      const start = performance.now();
      clearInterval(this.timer);
      const tick = () => {
        const seconds = Math.max(0, Math.ceil((left - (performance.now() - start)) / SECOND_MS));
        this.label.set(
          `${Math.floor(seconds / MINUTE_S)}:${String(seconds % MINUTE_S).padStart(2, '0')}`,
        );
        if (seconds === 0) {
          clearInterval(this.timer);
          this.over.emit();
        }
      };
      this.timer = setInterval(tick, SECOND_MS);
      tick();
    });
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }
}
