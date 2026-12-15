import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { CatalogItemView } from '@lfd/contracts';
import {
  FoldButtonIconComponent,
  FoldComboboxComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  type FoldSelectOption,
} from 'fold-ng';

import type { ExtraChange, ExtraInput } from '../delivered-review-input';
import { SALE_UNIT_OPTIONS } from '../delivered-adjustment-wording';
import { amountTone, effectLabel } from '../delivered-review-wording';

/**
 * **« Livré en plus »** (SPEC § 4) : une ligne par article parti hors
 * commande — l'article, « 0 » commandé, la quantité (1 au moins), ce qu'il
 * ajoute, lu à l'aperçu serveur, et la corbeille. Le dialogue tient la liste
 * et ses deux boutons « + Ajouter un article ».
 */
@Component({
  selector: 'app-delivered-review-extras',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonIconComponent,
    FoldComboboxComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './delivered-review-extras.html',
  styleUrl: './delivered-review-extras.scss',
})
export class DeliveredReviewExtras {
  readonly extras = input.required<readonly ExtraInput[]>();
  readonly catalog = input.required<readonly CatalogItemView[] | 'failed' | null>();
  readonly disabled = input(false);
  /** Ce que chaque article ajoute, dans l'ordre de la liste ; vide sans aperçu. */
  readonly effects = input<readonly number[]>([]);
  readonly extraChange = output<ExtraChange>();
  readonly remove = output<number>();

  protected readonly unitOptions = SALE_UNIT_OPTIONS;
  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() => {
    const catalog = this.catalog();
    return Array.isArray(catalog)
      ? catalog.map((item) => ({ value: item.sku, label: item.name }))
      : [];
  });

  protected effect(position: number): string {
    return effectLabel(this.effects()[position] ?? 0);
  }

  protected tone(position: number): string {
    return amountTone(this.effects()[position] ?? 0);
  }

  protected choose(extra: ExtraInput, sku: string): void {
    const catalog = this.catalog();
    const item = Array.isArray(catalog) ? catalog.find((entry) => entry.sku === sku) : undefined;
    this.patch(extra, { sku, unit: item?.saleUnit ?? 'piece' });
  }

  protected patch(extra: ExtraInput, patch: ExtraChange['patch']): void {
    this.extraChange.emit({ key: extra.key, patch });
  }
}
