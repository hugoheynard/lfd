import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { OrderRhythmCell } from '@lfd/backoffice-contracts';

import { HEAT_LEVELS, heatGrid } from '../order-rhythm-format';

/**
 * **La grille jour × heure** : plus la case est foncée, plus on y commande. Un
 * vrai tableau, dont chaque case dit son compte au survol et au lecteur d'écran.
 */
@Component({
  selector: 'app-order-hours-heatmap',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-hours-heatmap.html',
  styleUrl: './order-hours-heatmap.scss',
})
export class OrderHoursHeatmap {
  readonly cells = input.required<readonly OrderRhythmCell[]>();

  protected readonly grid = computed(() => heatGrid(this.cells()));
  protected readonly levels = Array.from({ length: HEAT_LEVELS + 1 }, (_, level) => level);
}
