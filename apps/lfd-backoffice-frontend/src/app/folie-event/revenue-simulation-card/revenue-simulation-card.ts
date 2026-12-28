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
import { RouterLink } from '@angular/router';
import type {
  FolieEventRevenueSimulationView,
  FolieEventRevenueSliceView,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { startLabel } from '../data/labels';
import { counted } from '../data/refund-labels';
import { SalesService } from '../data/sales.service';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **La recette si tout se vend**, telle que l'API la calcule : le total, puis
 * les tranches de chaque tarif. La carte dit ce que ce chiffre ne compte pas, et
 * renvoie au bilan pour l'argent encaissé.
 */
@Component({
  selector: 'app-fe-revenue-simulation-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
    RouterLink,
  ],
  templateUrl: './revenue-simulation-card.html',
  styleUrl: './revenue-simulation-card.scss',
})
export class RevenueSimulationCard {
  private readonly api = inject(SalesService);

  readonly eventId = input.required<string>();
  /** Change après chaque enregistrement de la page. */
  readonly revision = input(0);

  protected readonly state = signal<LoadState>('loading');
  protected readonly loadError = signal('');
  private readonly read = signal<FolieEventRevenueSimulationView | null>(null);
  protected readonly simulation = computed(() => {
    const view = this.read();
    return view === null ? null : wordsOf(view);
  });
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
    const turn = ++this.asked;
    if (this.state() === 'error') {
      this.state.set('loading');
    }
    try {
      const view = await this.api.simulation(this.eventId());
      if (turn === this.asked) {
        this.read.set(view);
        this.state.set('ready');
      }
    } catch (error) {
      if (turn === this.asked) {
        this.loadError.set(httpErrorMessage(error, 'Le serveur n’a pas répondu.'));
        this.state.set('error');
      }
    }
  }
}

function wordsOf({ at, revenueCents, ticketTypes }: FolieEventRevenueSimulationView) {
  return {
    at: startLabel(at),
    total: formatCents(revenueCents),
    ticketTypes: ticketTypes.map((type) => ({
      id: type.id,
      name: type.name,
      summary: `${formatCents(type.revenueCents)} pour ${counted(type.seats, 'place')}`,
      slices: type.slices.map(sliceSentence),
    })),
  };
}

function sliceSentence({ count, priceCents, rule }: FolieEventRevenueSliceView): string {
  return `${counted(count, 'billet')} à ${formatCents(priceCents)} (${ruleLabel(rule)})`;
}

/** D'où vient le prix d'une tranche : `base`, `step:<id>` ou `manual:<id>`. */
function ruleLabel(rule: string): string {
  if (rule.startsWith('manual:')) {
    return 'prix changé à la main';
  }
  return rule.startsWith('step:') ? 'échelle de prix' : 'prix de départ';
}
