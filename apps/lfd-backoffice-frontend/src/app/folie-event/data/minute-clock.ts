import { DestroyRef, inject, Injectable, signal } from '@angular/core';

/** Un compte à rebours se dit à la minute : deux battements par minute ne la manquent pas. */
const TICK_MS = 30_000;

/** **Maintenant**, pour un compte à rebours. Fournie par la page, doublée dans les tests. */
@Injectable()
export class MinuteClock {
  private readonly current = signal(Date.now());
  /** En millisecondes. */
  readonly now = this.current.asReadonly();

  constructor() {
    const timer = setInterval(() => this.current.set(Date.now()), TICK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
