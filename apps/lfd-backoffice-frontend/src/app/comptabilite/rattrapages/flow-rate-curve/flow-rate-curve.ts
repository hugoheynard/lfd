import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FlowRateWeekView } from '@lfd/backoffice-contracts';

import { Chart, type ChartOption } from '../../../shared/chart/chart';
import { flowRateCurveOption, weekSentence } from '../../flow-rate-chart';

/**
 * **La courbe des douze semaines** du taux de commandes passées par le flux
 * (plan `le-pointage-et-les-rattrapages.md`) : le graphe partagé du
 * back-office (`app-chart`), et la même information en liste pour qui ne voit
 * pas le canevas — une phrase par semaine, trous compris (« non mesurée »,
 * « aucune commande servie »).
 */
@Component({
  selector: 'app-flow-rate-curve',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Chart],
  templateUrl: './flow-rate-curve.html',
  styleUrl: './flow-rate-curve.scss',
})
export class FlowRateCurve {
  readonly curve = input.required<readonly FlowRateWeekView[]>();

  protected readonly option = computed<ChartOption>(() => flowRateCurveOption(this.curve()));
  protected readonly sentences = computed(() =>
    this.curve().map((week) => ({ weekStart: week.weekStart, text: weekSentence(week) })),
  );
}
