import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { RevenueReportView } from '@lfd/backoffice-contracts';
import {
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldInfoComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { deliveryRowsOf, type DeliveryRow } from '../revenue-delivery-rows';

/** **Les frais de livraison** : leur poids dans le CA livré, et ce qui a été offert. */
@Component({
  selector: 'app-revenue-delivery-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldInfoComponent,
  ],
  templateUrl: './revenue-delivery-card.html',
})
export class RevenueDeliveryCard {
  readonly fees = input.required<RevenueReportView['deliveryFees']>();

  protected readonly rows = computed(() => deliveryRowsOf(this.fees()));

  protected readonly columns: readonly FoldTableColumn<DeliveryRow>[] = [
    { key: 'label', label: 'HT' },
    { key: 'current', label: 'Période', numeric: true },
    { key: 'previous', label: 'Précédente', numeric: true },
    { key: 'delta', label: 'Évolution', numeric: true },
  ];

  protected readonly rowKey = (row: DeliveryRow): string => row.key;
}
