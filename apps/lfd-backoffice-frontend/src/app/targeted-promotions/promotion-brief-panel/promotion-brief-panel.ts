import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FoldFieldComponent, FoldFieldListComponent } from 'fold-ng';

import type { PromotionBrief } from '../promotion-brief';

/**
 * **Une promotion, d'un coup d'œil** : la remise en grand, puis une ligne par
 * question. La carte de la liste et la fiche montrent la même ; ce que
 * l'appelant projette (nom, état, description) se lit au-dessus des lignes.
 */
@Component({
  selector: 'app-promotion-brief-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldFieldComponent, FoldFieldListComponent],
  templateUrl: './promotion-brief-panel.html',
  styleUrl: './promotion-brief-panel.scss',
})
export class PromotionBriefPanel {
  readonly brief = input.required<PromotionBrief>();
}
