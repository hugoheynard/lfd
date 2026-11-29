import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { FlowRateView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDisclosureComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { parisToday } from '../../../shared/paris-today';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import {
  countedDaysLabel,
  countsLine,
  FLOW_RATE_PERIOD_OPTIONS,
  flowRatePeriodBounds,
  measuredSinceLabel,
  rateLabel,
  unmeasuredSentence,
  type FlowRatePeriod,
} from '../../flow-rate-wording';
import { FlowRateCurve } from '../flow-rate-curve/flow-rate-curve';
import { FlowRateDetail } from '../flow-rate-detail/flow-rate-detail';

/**
 * **Passées par le flux** — en tête de Comptabilité › Rattrapages (plan
 * `plan-pointage-avant-facture.md`, § 20 et § 23) : la part des commandes
 * servies de la période qui sont allées au bout sans aucun rattrapage, avec
 * ses comptes, la courbe des douze semaines et le détail sous un dépliant.
 *
 * Une période qui finit avant le jour de mesure se dit « non mesurée » —
 * jamais 100 % — et une période sans commande servie le dit en clair, jamais
 * « 0 % ». Une relecture ratée (changement de période) laisse la vue d'avant
 * à l'écran, et la carte dit quels jours elle compte : on ne lit jamais les
 * chiffres d'une période sous le nom d'une autre.
 */
@Component({
  selector: 'app-flow-rate-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDisclosureComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FlowRateCurve,
    FlowRateDetail,
  ],
  templateUrl: './flow-rate-card.html',
  styleUrl: './flow-rate-card.scss',
})
export class FlowRateCard {
  private readonly api = inject(AccountingAdjustmentsService);

  protected readonly periods = FLOW_RATE_PERIOD_OPTIONS;
  protected readonly period = signal<FlowRatePeriod>('this-month');
  protected readonly view = signal<FlowRateView | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);

  /** La phrase d'une période non mesurée, ou `null` quand elle l'est. */
  protected readonly unmeasured = computed(() => {
    const view = this.view();
    return view !== null && !view.measured ? unmeasuredSentence(view) : null;
  });

  /** Le taux et ses comptes, ou `null` sans commande servie : jamais « 0 % ». */
  protected readonly rated = computed(() => {
    const view = this.view();
    const rate = view === null ? null : rateLabel(view.rate);
    return view === null || rate === null || view.served === 0
      ? null
      : { rate, counts: countsLine(view) };
  });

  protected readonly countedDays = computed(() => {
    const view = this.view();
    return view === null ? undefined : (countedDaysLabel(view) ?? undefined);
  });

  protected readonly measuredSince = computed(() => {
    const view = this.view();
    return view === null ? null : measuredSinceLabel(view);
  });

  constructor() {
    void this.load();
  }

  protected async choose(period: FlowRatePeriod): Promise<void> {
    this.period.set(period);
    await this.load();
  }

  /** Lit la période choisie ; un échec garde la vue d'avant (échec partiel). */
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    const { from, to } = flowRatePeriodBounds(this.period(), parisToday());
    try {
      this.view.set(await this.api.flowRate(from, to));
    } catch (caught) {
      this.loadError.set(
        httpErrorMessage(caught, 'Le taux de commandes passées par le flux est illisible.'),
      );
    } finally {
      this.loading.set(false);
    }
  }
}
