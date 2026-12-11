import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  DEFAULT_REVENUE_GRAIN,
  type RevenueBarsView,
  type RevenueGrain,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldViewToggleComponent,
} from 'fold-ng';

import { Chart } from '../../../shared/chart/chart';
import { narrowViewport } from '../../../shared/viewport/narrow-viewport';
import { revenueBarsOption } from '../revenue-bars-chart';
import { REVENUE_GRAIN_OPTIONS, revenueGrainOf } from '../revenue-format';
import { RevenueService } from '../revenue.service';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Le CA en barres**, au pas choisi : 31 jours, 8 semaines ou 12 mois. Un
 * diagramme à part de l'évolution : il répond à « combien par jour ? », pas à
 * « est-ce que ça monte ? », et ne suit donc pas la période de la page.
 */
@Component({
  selector: 'app-revenue-bars-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Chart,
    FoldButtonComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './revenue-bars-card.html',
  styleUrl: './revenue-bars-card.scss',
})
export class RevenueBarsCard {
  private readonly api = inject(RevenueService);

  protected readonly grainOptions = REVENUE_GRAIN_OPTIONS;
  protected readonly grain = signal<RevenueGrain>(DEFAULT_REVENUE_GRAIN);
  protected readonly split = signal(false);
  protected readonly state = signal<LoadState>('loading');
  private readonly view = signal<RevenueBarsView | null>(null);

  private readonly narrow = narrowViewport();

  protected readonly chart = computed(() => {
    const view = this.view();
    if (view === null) {
      return null;
    }
    // 31 barres sur un téléphone : pas la place d'un montant, l'infobulle le dit.
    const amounts = !(this.narrow() && view.grain === 'day');
    return revenueBarsOption(view, this.split(), amounts);
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const grain = this.grain();
    // Le graphe affiché reste pendant qu'un autre pas se charge : la carte ne saute pas.
    if (this.view() === null) {
      this.state.set('loading');
    }
    try {
      const view = await this.api.bars(grain);
      if (grain === this.grain()) {
        this.view.set(view);
        this.state.set('ready');
      }
    } catch {
      if (grain === this.grain()) {
        this.view.set(null);
        this.state.set('error');
      }
    }
  }

  protected chooseGrain(value: string): void {
    const grain = revenueGrainOf(value);
    if (grain === null || grain === this.grain()) {
      return;
    }
    this.grain.set(grain);
    void this.load();
  }
}
