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
import { RouterLink } from '@angular/router';
import type {
  FolieShopCustomerReturnLineView,
  FolieShopCustomerReturnView,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { momentLabel } from '../../../data/day-label';
import { articleName } from '../../data/article-name';
import { StockLocationsService } from '../../data/stock-locations.service';
import { CustomerReturnValueCard } from '../customer-return-value-card/customer-return-value-card';
import { CustomerReturnsService } from '../data/customer-returns.service';
import { returnedKey } from '../data/return-draft';
import { VERDICT_LABELS, VERDICT_TONES } from '../data/return-verdicts';

type Line = FolieShopCustomerReturnLineView;

/**
 * **Un retour client** (`documentation/folie-shop/plan-stock.md`, § 7.3) :
 * chaque pièce, son verdict, et où elle est rentrée. **2 appels** à
 * l'ouverture : le retour, et les emplacements, dont il ne porte que
 * l'identifiant. Sa valeur a sa carte, montée (1 appel de plus) sous
 * `folie_shop_stock_value` seulement.
 */
@Component({
  selector: 'app-customer-return-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CustomerReturnValueCard,
    FoldBackLinkComponent,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './customer-return-page.html',
  styleUrl: './customer-return-page.scss',
})
export class CustomerReturnPage {
  private readonly api = inject(CustomerReturnsService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly customerReturn = signal<FolieShopCustomerReturnView | null>(null);
  private readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  protected readonly canSeeValue = computed(() =>
    this.permissions.can('folie_shop_stock_value:read'),
  );
  protected readonly title = computed(() =>
    `Retour client ${this.customerReturn()?.reference ?? ''}`.trimEnd(),
  );
  protected readonly received = computed(() => {
    const current = this.customerReturn();
    return current === null ? '' : momentLabel(current.receivedAt);
  });
  protected readonly labels = VERDICT_LABELS;
  protected readonly tones = VERDICT_TONES;
  protected readonly columns = computed<readonly FoldTableColumn<Line>[]>(() => {
    const names = new Map(this.locations().map(({ id, name }) => [id, name]));
    return [
      { key: 'sku', label: 'Référence', value: (line) => line.sku },
      { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
      { key: 'verdict', label: 'Contrôle' },
      { key: 'quantity', label: 'Pièces', numeric: true, value: (line) => line.quantity },
      {
        key: 'place',
        label: 'Rentrée dans',
        value: ({ locationId }) =>
          locationId === null
            ? 'Nulle part : elle manquait'
            : (names.get(locationId) ?? 'Nom indisponible'),
      },
    ];
  });
  protected readonly rowKey = returnedKey;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected lineOf(line: Line): Line {
    return line;
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    // Sans les noms, le retour se lit encore : chaque ligne dit « Nom indisponible ».
    const locations = this.locationsApi.list('active').catch(() => []);
    try {
      const customerReturn = await this.api.one(id);
      this.locations.set(await locations);
      this.customerReturn.set(customerReturn);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
