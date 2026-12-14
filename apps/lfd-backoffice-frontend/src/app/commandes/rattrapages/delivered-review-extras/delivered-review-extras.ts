import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { CatalogItemView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldComboboxComponent,
  FoldFieldsetComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  type FoldSelectOption,
} from 'fold-ng';

import type { ExtraInput } from '../delivered-review-input';
import { SALE_UNIT_OPTIONS } from '../delivered-adjustment-wording';
import { ReviewReason } from '../review-reason/review-reason';

/**
 * **« Articles en plus »**, en bas du panneau : ce qui est parti sans ligne
 * d'origine. Chaque article se cherche au catalogue ; « Un article en plus »
 * en ajoute un, « Retirer » l'enlève. Le dialogue tient la liste.
 */
@Component({
  selector: 'app-delivered-review-extras',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldComboboxComponent,
    FoldFieldsetComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    ReviewReason,
  ],
  templateUrl: './delivered-review-extras.html',
  styleUrl: './delivered-review-extras.scss',
})
export class DeliveredReviewExtras {
  readonly extras = input.required<readonly ExtraInput[]>();
  readonly catalog = input.required<readonly CatalogItemView[] | 'failed' | null>();
  readonly disabled = input(false);
  readonly extraChange = output<ExtraInput>();
  readonly add = output();
  readonly remove = output<number>();

  protected readonly unitOptions = SALE_UNIT_OPTIONS;
  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() => {
    const catalog = this.catalog();
    return Array.isArray(catalog)
      ? catalog.map((item) => ({ value: item.sku, label: `${item.name} (${item.sku})` }))
      : [];
  });

  protected choose(extra: ExtraInput, sku: string): void {
    const catalog = this.catalog();
    const item = Array.isArray(catalog) ? catalog.find((entry) => entry.sku === sku) : undefined;
    this.extraChange.emit({ ...extra, sku, unit: item?.saleUnit ?? 'piece' });
  }

  protected patch(extra: ExtraInput, change: Partial<ExtraInput>): void {
    this.extraChange.emit({ ...extra, ...change });
  }
}
