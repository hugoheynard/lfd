import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FoldCalloutComponent, FoldNumberInputComponent } from 'fold-ng';

import type { MissingOptionsAnswers, ShortLine } from '../missing-options/missing-options';

/**
 * **« Parmi ce qui manque, combien étaient tranchés ? »** — un champ par choix
 * de la ligne, borné par ce qui manque. Le dialogue qui le porte tient les
 * réponses ({@link MissingOptionsAnswers}) et les envoie.
 */
@Component({
  selector: 'app-missing-options-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldNumberInputComponent],
  templateUrl: './missing-options-fields.html',
  styleUrl: './missing-options-fields.scss',
})
export class MissingOptionsFields {
  readonly line = input.required<ShortLine>();
  readonly answers = input.required<MissingOptionsAnswers>();

  protected readonly options = computed(() => this.answers().of(this.line()));
  protected readonly problem = computed(() => this.answers().problemOf(this.line()));

  protected readonly question = computed(() => {
    const missing = this.line().quantity - this.line().packed;
    return missing === 1
      ? `${this.line().productName} : 1 pièce manque. Avait-elle une option ?`
      : `${this.line().productName} : ${String(missing)} pièces manquent. Combien avec chaque option ?`;
  });
}
