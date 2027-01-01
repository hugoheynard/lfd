import { Component, computed, input, output } from '@angular/core';
import { FoldButtonComponent } from 'fold-ng';

import { euros } from '../../invoice-dossier-format';

/** **La barre de sélection au téléphone** : collée en bas, tant qu'une pièce est cochée. */
@Component({
  selector: 'app-recap-mobile-selection',
  imports: [FoldButtonComponent],
  templateUrl: './recap-mobile-selection.html',
  styleUrl: './recap-mobile-selection.scss',
})
export class RecapMobileSelection {
  readonly count = input.required<number>();
  readonly netTtcCents = input.required<number>();
  readonly busy = input(false);
  readonly download = output();

  protected readonly euros = euros;
  protected readonly label = computed(
    () => `${String(this.count())} sélectionnée${this.count() > 1 ? 's' : ''}`,
  );
}
