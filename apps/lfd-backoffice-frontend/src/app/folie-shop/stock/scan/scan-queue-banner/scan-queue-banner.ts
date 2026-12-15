import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  type FoldCalloutVariant,
  FoldInlineConfirmComponent,
} from 'fold-ng';

import { type QueuedReading, readingsLabel } from '../data/scan-reading';
import type { ScanSession } from '../data/scan-session';

/**
 * **Où en sont les lectures de ce poste** (`plan-stock.md`, § 6), toujours à
 * l'écran : combien attendent, si le serveur répond, et le geste de sortie
 * quand il refuse. Rien ne sort de la file sans un envoi accepté ou un retrait
 * confirmé ici.
 */
@Component({
  selector: 'app-scan-queue-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FoldButtonComponent, FoldCalloutComponent, FoldInlineConfirmComponent],
  templateUrl: './scan-queue-banner.html',
  styleUrl: './scan-queue-banner.scss',
  host: { '(window:online)': 'online.set(true)', '(window:offline)': 'online.set(false)' },
})
export class ScanQueueBanner {
  readonly session = input.required<ScanSession>();

  protected readonly online = signal(navigator.onLine);
  protected readonly busy = signal(false);
  protected readonly state = computed(() => this.session().state());
  protected readonly waiting = computed(() => this.session().waiting());

  protected readonly variant = computed<FoldCalloutVariant>(() => {
    const { kind } = this.state();
    if (kind === 'refused' || kind === 'signed_out' || kind === 'unreadable') {
      return 'alert';
    }
    return this.online() && kind !== 'retry' ? 'info' : 'warning';
  });

  protected readonly network = computed(() => {
    if (!this.online()) {
      return 'Hors ligne';
    }
    return this.state().kind === 'retry' ? 'Serveur injoignable' : 'En ligne';
  });

  protected readonly count = computed(() => {
    const count = this.waiting().length;
    return count === 0 ? 'aucune lecture en attente' : `${readingsLabel(count)} en attente d’envoi`;
  });

  /** Ce qu'il faut savoir de plus ; `null` quand tout suit son cours. */
  protected readonly detail = computed<string | null>(() => {
    const state = this.state();
    if (this.waiting().length > 0 && !this.online() && state.kind !== 'refused') {
      return this.session().durable
        ? 'Continuez à scanner : tout part au retour du réseau.'
        : 'Gardez cette page ouverte : tout part au retour du réseau.';
    }
    return 'message' in state ? state.message : null;
  });

  protected readonly canRetry = computed(() => {
    const { kind } = this.state();
    return this.waiting().length > 0 && kind !== 'idle' && kind !== 'sending';
  });
  protected readonly refused = computed(() => this.state().kind === 'refused');
  protected readonly discardAllMessage = computed(
    () =>
      `${readingsLabel(this.waiting().length)} ne seront jamais comptées par le serveur. Notez les codes d’abord si les pièces sont là.`,
  );

  async retry(): Promise<void> {
    this.busy.set(true);
    try {
      await this.session().retry();
    } finally {
      this.busy.set(false);
    }
  }

  async discard(readings: readonly QueuedReading[]): Promise<void> {
    await this.session().discard(readings);
  }
}
