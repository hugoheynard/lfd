import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { CatalogItemView, OrderSaleUnit, SubstitutionPricing } from '@lfd/contracts';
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

/** « Et le croissant d'origine ? » — repris, ou resté chez le client. */
const ORIGINAL_FATE_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: TAKEN_BACK, label: 'On l’a repris' },
  { value: KEPT, label: 'Il est resté chez le client' },
];

/**
 * **La sous-ligne « Ce qui est parti à la place »**, dépliée sous la ligne qui a manqué
 * (`plan-revoir-le-bon-remis.md`, « Le panneau ») : le remplaçant cherché au
 * catalogue, son unité, sa quantité, ce qu'est devenu l'article d'origine
 * — repris, la ligne le perd ; laissé au client, elle le garde et le
 * remplaçant est au prix du remplaçant. Une phrase dit la conséquence du
 * choix. Elle ne fait que rendre la saisie changée ; la ligne recompose son
 * livré.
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
  /** Le prix choisi pour les remplaçants repris ; `null` tant qu'il n'est pas choisi. */
  readonly pricing = input<SubstitutionPricing | null>(null);
  readonly disabled = input(false);
  readonly replacementChange = output<ReplacementInput>();
  readonly replacedQuantityChange = output<number | null>();
  readonly originalKeptChange = output<boolean>();

  protected readonly unitOptions = SALE_UNIT_OPTIONS;
  protected readonly fateOptions = computed<readonly FoldViewToggleOption[]>(() =>
    ORIGINAL_FATE_OPTIONS.map((option) => ({ ...option, disabled: this.disabled() })),
  );
  protected readonly question = computed(() => `Et le ${this.article().productName} d’origine ?`);
  /** Repris : ce que devient la facture, selon le prix choisi pour les remplaçants. */
  protected readonly takenBackSentence = computed(() => {
    switch (this.pricing()) {
      case 'as_ordered':
        return 'On l’a repris : il sort de la facture, et le remplaçant est facturé au prix de l’original — jamais plus cher pour le client.';
      case 'replacement':
        return 'On l’a repris : il sort de la facture, et le remplaçant est facturé à son propre prix.';
      case null:
        return 'On l’a repris : il sort de la facture. Choisissez plus bas le prix du remplaçant.';
    }
  });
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
