import { Component, computed, input, output } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCheckboxComponent,
  FoldDropdownComponent,
  FoldDropdownItemComponent,
  FoldPopoverTriggerDirective,
} from 'fold-ng';

import { euros } from '../../invoice-dossier-format';
import { PICK_ALL, PICK_NONE, type QuickPick, type QuickPickOption } from '../recap-selection';

/**
 * **La sélection du récap**, au-dessus du tableau : tout cocher, la sélection
 * rapide, puis, dès qu'une pièce est cochée, leur nombre, leur montant et le
 * téléchargement.
 */
@Component({
  selector: 'app-recap-selection-bar',
  imports: [
    FoldButtonComponent,
    FoldCheckboxComponent,
    FoldDropdownComponent,
    FoldDropdownItemComponent,
    FoldPopoverTriggerDirective,
  ],
  templateUrl: './recap-selection-bar.html',
  styleUrl: './recap-selection-bar.scss',
})
export class RecapSelectionBar {
  readonly picks = input.required<readonly QuickPickOption[]>();
  /** Les pièces cochées, et leur net. */
  readonly count = input.required<number>();
  readonly netTtcCents = input.required<number>();
  /** Combien de pièces peuvent se cocher. */
  readonly selectable = input.required<number>();
  readonly busy = input(false);
  readonly pick = output<QuickPick>();
  readonly download = output();

  protected readonly euros = euros;
  protected readonly none = PICK_NONE;
  protected readonly all = computed(
    () => this.selectable() > 0 && this.count() === this.selectable(),
  );
  protected readonly some = computed(() => this.count() > 0 && !this.all());
  protected readonly label = computed(() => {
    const plural = this.count() > 1 ? 's' : '';
    return `${String(this.count())} facture${plural} sélectionnée${plural}`;
  });

  protected toggleAll(): void {
    this.pick.emit(this.all() ? PICK_NONE : PICK_ALL);
  }
}
