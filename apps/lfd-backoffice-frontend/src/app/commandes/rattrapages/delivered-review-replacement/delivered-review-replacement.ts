import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { CatalogItemView, OrderSaleUnit } from '@lfd/contracts';
import {
  FoldComboboxComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldViewToggleComponent,
  type FoldSelectOption,
  type FoldViewToggleOption,
} from 'fold-ng';

import type { HandedOverArticle } from '../handed-over-note';
import type { OwnReasonInput, ReplacementInput } from '../delivered-review-input';
import { quantityFieldLabel, SALE_UNIT_OPTIONS } from '../delivered-adjustment-wording';
import { ReviewReason } from '../review-reason/review-reason';

const TAKEN_BACK = 'taken_back';
const KEPT = 'kept';

/** « L'article d'origine : repris / laissé au client ». */
const ORIGINAL_FATE_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: TAKEN_BACK, label: 'Repris' },
  { value: KEPT, label: 'Laissé au client' },
];

/**
 * **La sous-ligne « Remplacé par »**, dépliée sous la ligne qui a manqué
 * (`plan-revoir-le-bon-remis.md`, « Le panneau ») : le remplaçant cherché au
 * catalogue, son unité, sa quantité, ce qu'est devenu l'article d'origine
 * — repris, la ligne le perd ; laissé au client, elle le garde et le
 * remplaçant est au prix du remplaçant. Elle ne fait que rendre la saisie
 * changée ; la ligne recompose son livré.
 */
@Component({
  selector: 'app-delivered-review-replacement',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldComboboxComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldViewToggleComponent,
    ReviewReason,
  ],
  templateUrl: './delivered-review-replacement.html',
  styleUrl: './delivered-review-replacement.scss',
})
export class DeliveredReviewReplacement {
  readonly article = input.required<HandedOverArticle>();
  readonly replacement = input.required<ReplacementInput>();
  /** Le plafond de ce que la ligne peut perdre : son livré corrigé. */
  readonly replacedMax = input.required<number>();
  /** Le catalogue vendable ; `null` en lecture, `'failed'` illisible (saisie de la référence). */
  readonly catalog = input.required<readonly CatalogItemView[] | 'failed' | null>();
  readonly disabled = input(false);
  readonly replacementChange = output<ReplacementInput>();
  readonly replacedQuantityChange = output<number | null>();
  readonly originalKeptChange = output<boolean>();

  protected readonly unitOptions = SALE_UNIT_OPTIONS;
  protected readonly fateOptions = computed<readonly FoldViewToggleOption[]>(() =>
    ORIGINAL_FATE_OPTIONS.map((option) => ({ ...option, disabled: this.disabled() })),
  );
  protected readonly fate = computed(() => (this.replacement().originalKept ? KEPT : TAKEN_BACK));
  protected readonly replacedHint = computed(() =>
    this.replacement().originalKept
      ? 'La ligne les garde : ils restent facturés.'
      : 'Ce que la ligne perd sur le bon.',
  );
  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() => {
    const catalog = this.catalog();
    return Array.isArray(catalog)
      ? catalog.map((item) => ({ value: item.sku, label: `${item.name} (${item.sku})` }))
      : [];
  });
  protected readonly replacedLabel = computed(() =>
    quantityFieldLabel(
      `Quantité remplacée de ${this.article().productName}`,
      this.article().saleUnit,
    ),
  );
  protected readonly replacementLabel = computed(() =>
    this.replacement().replacementUnit === 'weight'
      ? 'Quantité du remplaçant, en grammes'
      : 'Quantité du remplaçant',
  );

  /** Un produit choisi : sa référence, et son unité de vente — qu'on peut encore changer. */
  protected choose(sku: string): void {
    const catalog = this.catalog();
    const item = Array.isArray(catalog) ? catalog.find((entry) => entry.sku === sku) : undefined;
    this.emit({ replacementSku: sku, replacementUnit: item?.saleUnit ?? 'piece' });
  }

  protected type(sku: string): void {
    this.emit({ replacementSku: sku });
  }

  protected unit(unit: OrderSaleUnit): void {
    this.emit({ replacementUnit: unit });
  }

  protected quantity(quantity: number | null): void {
    this.emit({ replacementQuantity: quantity });
  }

  protected setFate(value: string): void {
    this.originalKeptChange.emit(value === KEPT);
  }

  protected reason(reason: OwnReasonInput | null): void {
    this.emit({ reason });
  }

  private emit(change: Partial<ReplacementInput>): void {
    this.replacementChange.emit({ ...this.replacement(), ...change });
  }
}
