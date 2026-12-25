import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { ClientLocale } from '../../client-locale.service';
import { fill } from '../../copy/client-copy.service';
import { operationPageCopy } from '../../copy/screens/operation-page.copy';
import { screenCopy } from '../../copy/shop-copy-composer';
import { shortDate, shortTime } from '../../shop/operations';
import { isReached, timeLeftUntil } from '../time-left';

const TICK_MS = 1000;

/** À zéro, on redemande l'ouverture à ce rythme : le serveur reste juge de l'heure. */
export const REACHED_EVERY_MS = 15_000;

/**
 * **Le compte à rebours jusqu'à l'ouverture des commandes** (G4).
 *
 * À zéro il n'ouvre rien : il prévient la page (`reached`), qui relit le
 * catalogue. L'horloge du client peut avancer, et le rayon est gardé quelques
 * dizaines de secondes côté serveur : il prévient donc de nouveau tant qu'il
 * est affiché.
 *
 * Un lecteur d'écran reçoit la date, pas chaque seconde.
 */
@Component({
  selector: 'app-operation-countdown',
  templateUrl: './operation-countdown.html',
  styleUrl: './operation-countdown.scss',
})
export class OperationCountdown {
  /** L'instant ISO de l'ouverture. */
  readonly until = input.required<string>();
  readonly reached = output<void>();

  protected readonly c = screenCopy('operationPage', operationPageCopy);
  private readonly locale = inject(ClientLocale);
  private readonly now = signal(new Date());
  private lastReached = 0;

  protected readonly opensOn = computed(() => {
    const locale = this.locale.current();
    return fill(this.c().countdown.opensOn, {
      date: shortDate(this.until(), locale),
      time: shortTime(this.until(), locale),
    });
  });

  protected readonly cells = computed(() => {
    const words = this.c().countdown;
    const left = timeLeftUntil(this.until(), this.now());
    return [
      { id: 'days', value: String(left?.days ?? 0), label: words.days },
      { id: 'hours', value: twoDigits(left?.hours), label: words.hours },
      { id: 'minutes', value: twoDigits(left?.minutes), label: words.minutes },
      { id: 'seconds', value: twoDigits(left?.seconds), label: words.seconds },
    ];
  });

  constructor() {
    const destroyed = inject(DestroyRef);
    // Au navigateur seulement : un minuteur retiendrait le rendu serveur.
    afterNextRender(() => {
      const timer = setInterval(() => this.tick(new Date()), TICK_MS);
      destroyed.onDestroy(() => clearInterval(timer));
    });
  }

  private tick(now: Date): void {
    this.now.set(now);
    if (isReached(this.until(), now) && now.getTime() - this.lastReached >= REACHED_EVERY_MS) {
      this.lastReached = now.getTime();
      this.reached.emit();
    }
  }
}

function twoDigits(value: number | undefined): string {
  return String(value ?? 0).padStart(2, '0');
}
