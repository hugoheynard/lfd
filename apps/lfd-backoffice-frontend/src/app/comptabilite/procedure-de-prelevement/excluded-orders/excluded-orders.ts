import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { formatCents, formatOrderDate } from '@lfd/b2b-ui/order';

import { excludedRowKey, type ExcludedRow } from '../excluded-row';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'order', label: 'Bon ou facture' },
  { key: 'company', label: 'Société' },
  { key: 'amount', label: 'Montant' },
  { key: 'reason', label: 'Raison' },
  { key: 'actions', label: '' },
];

/**
 * **Les bons et les factures libres écartés** à la dernière préparation, et leur raison : ils
 * reviennent au lot suivant une fois corrigés, ou se règlent autrement — la
 * page ouvre le panneau, ce composant ne fait que le demander.
 */
@Component({
  selector: 'app-excluded-orders',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './excluded-orders.html',
  styleUrl: './excluded-orders.scss',
})
export class ExcludedOrders {
  readonly exclusions = input.required<readonly ExcludedRow[]>();
  readonly canWrite = input(false);

  readonly settle = output<ExcludedRow>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = excludedRowKey;

  protected cents(amount: number): string {
    return formatCents(amount);
  }

  protected dateOf(iso: string): string {
    return formatOrderDate(iso);
  }
}
