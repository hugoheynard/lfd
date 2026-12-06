import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import type { DeliveredCorrectionLineView } from '@lfd/contracts';
import {
  FoldDataTableComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { euros } from '../../../comptabilite/invoice-dossier-format';

const COLUMNS: readonly FoldTableColumn<DeliveredCorrectionLineView>[] = [
  { key: 'article', label: 'Article', value: (line) => line.productName },
  {
    key: 'before',
    label: 'Remis',
    numeric: true,
    value: (line) => saleQuantityLabel(line.quantityBefore, line.saleUnit),
  },
  {
    key: 'after',
    label: 'Corrigé',
    numeric: true,
    value: (line) => saleQuantityLabel(line.quantityAfter, line.saleUnit),
  },
  {
    key: 'totalBefore',
    label: 'HT remis',
    numeric: true,
    value: (line) => euros(line.lineTotalBeforeCents),
  },
  {
    key: 'totalAfter',
    label: 'HT corrigé',
    numeric: true,
    value: (line) => euros(line.lineTotalAfterCents),
  },
];

/**
 * **Le bon corrigé, tel que l'aperçu de « Corriger le livré » le rend** (doc
 * d'état `le-pointage-et-les-rattrapages.md`) : le bon remis et le bon
 * corrigé ligne à ligne, puis le facturable avant et après — tu pour une
 * commande sans argent.
 */
@Component({
  selector: 'app-correction-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldDataTableComponent, FoldFieldComponent, FoldFieldListComponent],
  templateUrl: './correction-preview.html',
  styleUrl: './correction-preview.scss',
})
export class CorrectionPreview {
  readonly noteNumber = input.required<string>();
  readonly lines = input.required<readonly DeliveredCorrectionLineView[]>();
  /** TTC en centimes, le bon remis. */
  readonly billableBeforeCents = input.required<number>();
  /** TTC en centimes, le bon corrigé. */
  readonly billableAfterCents = input.required<number>();
  /**
   * Une commande offerte ou interne : ses deux facturables disent zéro, et
   * le récapitulatif sans argent dit ce qu'elle vaut à la place.
   */
  readonly moneyless = input(false);

  protected readonly columns = COLUMNS;
  protected readonly lineKey = (line: DeliveredCorrectionLineView): string => line.sku;

  protected readonly caption = computed(() => `Le bon ${this.noteNumber()}, remis puis corrigé`);
  protected readonly before = computed(() => `${euros(this.billableBeforeCents())} TTC`);
  protected readonly after = computed(() => `${euros(this.billableAfterCents())} TTC`);
}
