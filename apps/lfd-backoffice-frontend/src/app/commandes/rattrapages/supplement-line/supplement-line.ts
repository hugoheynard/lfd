import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { OrderSaleUnit } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldComboboxComponent,
  FoldFieldsetComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { SALE_UNIT_OPTIONS } from '../../../comptabilite/delivered-adjustment-wording';
import type { SupplementLineInput } from '../supplement-lines';

/** Où en est le catalogue où l'on cherche l'article. */
export type SupplementCatalogState = 'loading' | 'ready' | 'failed';

/**
 * **Une ligne de « Des articles en plus »** : l'article cherché au catalogue
 * (ou tapé par sa référence quand le catalogue ne se lit pas), son unité, sa
 * quantité, et « Retirer la ligne ». La ligne ne garde rien : chaque saisie
 * remonte à la fenêtre, qui tient les lignes et le brouillon.
 */
@Component({
  selector: 'app-supplement-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldComboboxComponent,
    FoldFieldsetComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './supplement-line.html',
  styleUrl: './supplement-line.scss',
})
export class SupplementLine {
  readonly line = input.required<SupplementLineInput>();
  readonly position = input.required<number>();
  /** Le catalogue vendable ; un article déjà sur une autre ligne y est grisé. */
  readonly options = input.required<readonly FoldSelectOption<string>[]>();
  readonly catalog = input.required<SupplementCatalogState>();
  /** La seule ligne ne se retire pas. */
  readonly removable = input.required<boolean>();
  /** L'article est aussi sur une autre ligne. */
  readonly repeated = input.required<boolean>();

  readonly chosen = output<string>();
  readonly typed = output<string>();
  readonly unitChange = output<OrderSaleUnit>();
  readonly quantityChange = output<number | null>();
  readonly removed = output<void>();

  protected readonly unitOptions = SALE_UNIT_OPTIONS;
  protected readonly quantityLabel = computed(() =>
    this.line().saleUnit === 'weight' ? 'Quantité en plus, en grammes' : 'Quantité en plus',
  );
  protected readonly searchValue = computed(() => {
    const sku = this.line().sku;
    return sku === '' ? null : sku;
  });
}
