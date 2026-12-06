import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { FlowRateView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../auth/permissions.store';
import { parisToday } from '../../shared/paris-today';
import { AccountingAdjustmentsService } from '../accounting-adjustments.service';
import {
  countsLine,
  flowRatePeriodBounds,
  measuredSinceLabel,
  rateLabel,
  unmeasuredSentence,
} from '../../commandes/rattrapages/flow-rate-wording';
import { openFlowRate } from '../../commandes/rattrapages/flow-rate-panel/flow-rate-panel';

/**
 * **La tuile « Passées par le flux »** du tableau de bord de la Comptabilité
 * (plan `le-pointage-et-les-rattrapages.md`) : le taux du mois en cours et
 * ses comptes, et le chemin vers la page Rattrapages.
 *
 * Elle ne s'affiche — et ne lit — qu'avec `b2b_accounting_adjustments:read`,
 * le droit de la page vers laquelle elle renvoie. Son échec est **partiel** :
 * il coûte sa phrase, jamais le tableau de bord, qui ne l'attend pas.
 */
@Component({
  selector: 'app-flow-rate-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './flow-rate-tile.html',
  styleUrl: './flow-rate-tile.scss',
})
export class FlowRateTile {
  private readonly api = inject(AccountingAdjustmentsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly panels = inject(FoldPanelHostService);

  /** Le détail du taux, dans un panneau : la page des rattrapages ne l'a plus. */
  protected openDetail(): void {
    openFlowRate(this.panels);
  }

  protected readonly visible = computed(() =>
    this.permissions.can('b2b_accounting_adjustments:read'),
  );
  protected readonly view = signal<FlowRateView | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);

  /** Le taux et ses comptes ; `null` quand il n'y a rien à chiffrer. */
  protected readonly rated = computed(() => {
    const view = this.view();
    const rate = view === null ? null : rateLabel(view.rate);
    return view === null || !view.measured || rate === null || view.served === 0
      ? null
      : { rate, counts: countsLine(view) };
  });

  /** Pourquoi il n'y a pas de taux, dit en clair : jamais 100 %, jamais 0 %. */
  protected readonly noRate = computed(() => {
    const view = this.view();
    if (view === null || this.rated() !== null) {
      return null;
    }
    return view.measured
      ? 'Aucune commande servie ce mois-ci pour l’instant.'
      : `Non mesurée. ${unmeasuredSentence(view)}`;
  });

  protected readonly measuredSince = computed(() => {
    const view = this.view();
    return view === null ? null : measuredSinceLabel(view);
  });

  constructor() {
    if (this.visible()) {
      void this.load();
    }
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    const { from, to } = flowRatePeriodBounds('this-month', parisToday());
    try {
      this.view.set(await this.api.flowRate(from, to));
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Le taux du mois est illisible.'));
    } finally {
      this.loading.set(false);
    }
  }
}
