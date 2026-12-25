import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import type {
  BasketClientele,
  ProductCompanionsView,
  RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { percentOf } from '../../chiffre-d-affaires/revenue-format';
import { ProductSalesService } from '../product-sales.service';

interface CompanionRow {
  readonly sku: string;
  readonly name: string;
  readonly together: string;
  readonly share: string;
  readonly usual: string;
}

/**
 * **Acheté avec.** Chaque article est mis en face de sa popularité habituelle :
 * un croissant présent dans une commande sur deux est « avec » tout, et ne dit
 * rien du produit.
 */
@Component({
  selector: 'app-product-companions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './product-companions.html',
  styleUrl: './product-companions.scss',
})
export class ProductCompanions implements OnInit {
  private readonly api = inject(ProductSalesService);

  readonly sku = input.required<string>();
  readonly period = input.required<RevenuePeriodKey>();
  readonly month = input<string | null>(null);
  readonly clientele = input<BasketClientele | null>(null);

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly view = signal<ProductCompanionsView | null>(null);

  protected readonly basis = computed(() => {
    const view = this.view();
    if (view === null) {
      return '';
    }
    const { productOrders } = view;
    return `Sur ${String(productOrders)} ${productOrders === 1 ? 'commande' : 'commandes'} avec ce produit.`;
  });
  protected readonly rows = computed<readonly CompanionRow[]>(() => {
    const view = this.view();
    return (view?.companions ?? []).map((row) => ({
      sku: row.sku,
      name: row.name,
      together: String(row.togetherOrders),
      share: percentOf(row.togetherOrders, view?.productOrders ?? 0),
      usual: percentOf(row.orders, view?.allOrders ?? 0),
    }));
  });
  protected readonly columns: readonly FoldTableColumn<CompanionRow>[] = [
    { key: 'name', label: 'Article' },
    { key: 'together', label: 'Ensemble', numeric: true },
    { key: 'share', label: 'Avec ce produit', numeric: true },
    { key: 'usual', label: 'Toutes commandes', numeric: true },
  ];
  protected readonly rowKey = (row: CompanionRow): string => row.sku;
  protected readonly empty = { title: 'Rien d’autre dans ces commandes.' };

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.view.set(
        await this.api.companions(this.sku(), this.period(), this.month(), this.clientele()),
      );
      this.state.set('ready');
    } catch {
      this.view.set(null);
      this.state.set('error');
    }
  }
}
