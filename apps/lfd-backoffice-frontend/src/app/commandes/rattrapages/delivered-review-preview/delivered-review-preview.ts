import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { DeliveredReviewFiguresView } from '@lfd/contracts';

import { amountTone, changeLabel, effectLabel, type AmountTone } from '../delivered-review-wording';

/** Une ligne de la synthèse : ce qui change, son montant signé, son ton. */
interface ChangeRow {
  readonly key: string;
  readonly label: string;
  readonly amount: string;
  readonly tone: AmountTone;
}

/**
 * **Les changements de « Ce que paiera le client »** (SPEC § 6) : une ligne
 * par changement, libellé à gauche, montant HT signé à droite, tels que
 * l'aperçu serveur les chiffre — sans note technique. Lue dans la colonne
 * de synthèse et dans le détail de la barre du bas.
 */
@Component({
  selector: 'app-delivered-review-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './delivered-review-preview.html',
  styleUrl: './delivered-review-preview.scss',
})
export class DeliveredReviewPreview {
  readonly figures = input.required<DeliveredReviewFiguresView>();

  protected readonly rows = computed<readonly ChangeRow[]>(() =>
    this.figures().changes.map((change, index) => ({
      key: `${change.kind}-${String(index)}`,
      label: changeLabel(change),
      amount: effectLabel(change.amountCents),
      tone: amountTone(change.amountCents),
    })),
  );
}
