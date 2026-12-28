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
import type { FolieEventFunnelStep, FolieEventFunnelTotalView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { SalesService } from '../data/sales.service';

type LoadState = 'loading' | 'error' | 'ready';

/** Les étapes en mots, dans l'ordre du parcours. */
const STEPS: readonly (readonly [FolieEventFunnelStep, string])[] = [
  ['viewed', 'Page vue'],
  ['selected', 'Séance choisie'],
  ['held', 'Places gardées'],
  ['paying', 'Paiement commencé'],
  ['paid', 'Payé'],
  ['expired', 'Délai dépassé'],
  ['failed', 'Paiement refusé'],
];

/**
 * **Le parcours d'achat** : combien de fois chaque étape a été atteinte. Les
 * étapes comptent par séance, pas par personne : aucun taux ne s'en tire.
 */
@Component({
  selector: 'app-fe-funnel-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './funnel-card.html',
  styleUrl: './funnel-card.scss',
})
export class FunnelCard {
  private readonly api = inject(SalesService);

  readonly eventId = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  private readonly totals = signal<readonly FolieEventFunnelTotalView[]>([]);
  protected readonly empty = computed(() => this.totals().every(({ count }) => count === 0));
  protected readonly rows = computed(() =>
    STEPS.map(([step, label]) => ({
      step,
      label,
      count: (this.totals().find((total) => total.step === step)?.count ?? 0).toLocaleString(
        'fr-FR',
      ),
    })),
  );

  constructor() {
    effect(() => {
      const id = this.eventId();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.eventId()): Promise<void> {
    this.state.set('loading');
    try {
      const { totals } = await this.api.funnel(id);
      if (id === this.eventId()) {
        this.totals.set(totals);
        this.state.set('ready');
      }
    } catch {
      if (id === this.eventId()) {
        this.state.set('error');
      }
    }
  }
}
