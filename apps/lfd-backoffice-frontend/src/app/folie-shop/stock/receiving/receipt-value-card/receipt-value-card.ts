import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type {
  FolieShopArticleLabelView,
  FolieShopReceiptValueView,
  FolieShopReceiptView,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import { centsFromMillicents } from '@lfd/money';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { articleName } from '../../data/article-name';
import { expectedDayLabel } from '../../data/incoming-stock';
import { ReceiptDesk } from '../data/receipt-desk';
import { ReceiptValuesService } from '../data/receipt-values.service';
import { ReceiptRateForm } from '../receipt-rate-form/receipt-rate-form';

type Entered = NonNullable<FolieShopReceiptValueView['entered']>;

/** Une ligne entrée au stock, en euros. */
interface ValueRow {
  readonly key: string;
  readonly sku: string;
  readonly order: string;
  readonly pieces: number;
  readonly goods: string;
  readonly landed: string;
  readonly article: FolieShopArticleLabelView | null;
}

const COLUMNS: readonly FoldTableColumn<ValueRow>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'order', label: 'Commande', value: (row) => row.order },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
  { key: 'goods', label: 'Marchandise', numeric: true, value: (row) => row.goods },
  { key: 'landed', label: 'Frais d’approche', numeric: true, value: (row) => row.landed },
];

/**
 * **Le change et la valeur** d'une réception (`plan-stock.md`, § 4.6, § 9.1) :
 * les taux à saisir, puis ce qui est entré au stock. La page ne monte cette
 * carte que sous `folie_shop_stock_value:read`. **1 appel** à l'ouverture, un
 * de plus après la validation.
 */
@Component({
  selector: 'app-receipt-value-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
    ReceiptRateForm,
  ],
  templateUrl: './receipt-value-card.html',
  styleUrl: './receipt-value-card.scss',
})
export class ReceiptValueCard {
  private readonly api = inject(ReceiptValuesService);
  private readonly permissions = inject(PermissionsStore);
  private readonly desk = inject(ReceiptDesk);

  readonly receipt = input.required<FolieShopReceiptView>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: ValueRow): string => row.key;
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly value = signal<FolieShopReceiptValueView | null>(null);
  protected readonly canSetRates = computed(
    () =>
      this.permissions.can('folie_shop_stock_value:write') && this.receipt().status === 'counting',
  );
  protected readonly rates = computed(() =>
    (this.value()?.currencies ?? []).map(({ code, rate }) => ({
      code,
      saved: rate,
      label:
        rate === null
          ? 'Taux pas encore saisi'
          : `1 € = ${rate.perEuro.replace('.', ',')} ${code}, le ${expectedDayLabel(rate.ratedOn)} (${rate.source})`,
    })),
  );
  protected readonly entered = computed(() => {
    const entered = this.value()?.entered ?? null;
    return entered === null
      ? null
      : {
          rows: valueRows(entered),
          total: euros(entered.totalMillicents),
          unallocated:
            entered.unallocatedMillicents === '0' ? null : euros(entered.unallocatedMillicents),
        };
  });

  /** Ce qui change la réponse : la réception, son état, et les devises de ses lignes. */
  private readonly subject = computed(() => {
    const { id, status, lines } = this.receipt();
    return [id, status, ...lines.map((line) => line.orderItemId)].join('\n');
  });

  constructor() {
    effect(() => {
      this.subject();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    const { id } = this.receipt();
    try {
      this.value.set(await this.api.one(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async rateSaved(): Promise<void> {
    await Promise.all([this.load(), this.desk.refresh()]);
  }
}

function valueRows({ lines, offOrder }: Entered): readonly ValueRow[] {
  return [
    ...lines.map((line) => ({
      key: line.lineId,
      sku: line.sku,
      article: line.article,
      order: line.orderReference,
      pieces: line.pieces,
      goods: euros(line.goodsMillicents),
      landed: euros(line.landedMillicents),
    })),
    ...offOrder.map((item) => ({
      key: `off-order/${item.sku}`,
      sku: item.sku,
      article: item.article,
      order: 'Hors commande',
      pieces: item.pieces,
      goods: euros(item.valueMillicents),
      landed: '—',
    })),
  ];
}

function euros(millicents: string): string {
  return formatCents(centsFromMillicents(Number(millicents)));
}
