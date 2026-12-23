import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type {
  FolieEventPriceChangeView,
  FolieEventPriceHistoryView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { startLabel } from '../data/labels';
import { SalesService } from '../data/sales.service';

type LoadState = 'loading' | 'error' | 'ready';

interface ChangeRow {
  readonly id: string;
  readonly title: string;
  readonly who: string;
  readonly fromLabel: string;
  readonly from: readonly string[];
  readonly toLabel: string;
  readonly to: readonly string[];
}

/**
 * **L'historique des prix** : quel prix, quand, par qui. Relu après chaque
 * enregistrement de la page (`revision`).
 */
@Component({
  selector: 'app-fe-price-history-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './price-history-card.html',
  styleUrl: './price-history-card.scss',
})
export class PriceHistoryCard {
  private readonly api = inject(SalesService);

  readonly eventId = input.required<string>();
  readonly revision = input(0);

  protected readonly state = signal<LoadState>('loading');
  private readonly history = signal<FolieEventPriceHistoryView>({ changes: [], truncated: false });
  protected readonly rows = computed(() => this.history().changes.map(rowOf));
  protected readonly truncated = computed(() => this.history().truncated);
  /** Une réponse en retard sur la dernière demande est jetée. */
  private asked = 0;

  constructor() {
    effect(() => {
      this.eventId();
      this.revision();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    this.asked += 1;
    const turn = this.asked;
    if (this.history().changes.length === 0) {
      this.state.set('loading');
    }
    try {
      const history = await this.api.priceHistory(this.eventId());
      if (turn === this.asked) {
        this.history.set(history);
        this.state.set('ready');
      }
    } catch {
      if (turn === this.asked) {
        this.state.set('error');
      }
    }
  }
}

function rowOf(change: FolieEventPriceChangeView): ChangeRow {
  const { id, source, at, by, subject, from, to } = change;
  const who = `${startLabel(at)} · ${by ?? 'le système'}`;
  if (source === 'ticket_types') {
    return {
      id,
      who,
      title: 'Liste des tarifs',
      fromLabel: 'Retiré',
      from,
      toLabel: 'Ajouté ou changé',
      to,
    };
  }
  return {
    id,
    who,
    title: source === 'recurring' ? `Événement récurrent « ${subject} »` : subject,
    fromLabel: 'Avant',
    from: from.length === 0 ? ['Aucun palier : le prix du tarif'] : from,
    toLabel: 'Après',
    to: to.length === 0 ? ['Aucun palier : le prix du tarif'] : to,
  };
}
