import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DEFAULT_DORMANT_DAYS, type DormantProductsView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldViewToggleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { dayLabel } from '../../chiffre-d-affaires/revenue-format';
import { DORMANT_DAYS_OPTIONS, dormantDaysOf } from '../product-sales-format';
import { ProductSalesService } from '../product-sales.service';

type LoadState = 'loading' | 'error' | 'ready';

interface DormantRow {
  readonly sku: string;
  readonly name: string;
  readonly family: string;
  /** Le jour qui dit depuis quand il dort : son arrivée, ou sa dernière commande. */
  readonly day: string;
}

/**
 * **Ce qui dort au catalogue** : les produits servis jamais commandés — avec
 * leur jour d'arrivée, pour ne pas accuser un produit arrivé hier — et ceux qui
 * l'ont été, mais plus depuis le seuil choisi
 * (`plan-analytics-produit.md`, § 2.5). Elle ne suit pas la période de la page :
 * « jamais » n'a pas de borne de date.
 */
@Component({
  selector: 'app-dormant-products-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './dormant-products-card.html',
  styleUrl: './dormant-products-card.scss',
})
export class DormantProductsCard {
  private readonly api = inject(ProductSalesService);

  protected readonly daysOptions = DORMANT_DAYS_OPTIONS;
  protected readonly days = signal(DEFAULT_DORMANT_DAYS);
  protected readonly state = signal<LoadState>('loading');
  private readonly view = signal<DormantProductsView | null>(null);

  protected readonly asleepSubtitle = computed(
    () =>
      `Commandés, mais plus depuis ${String(this.days())} jours, du plus endormi au moins endormi.`,
  );

  protected readonly neverOrdered = computed<readonly DormantRow[]>(() =>
    (this.view()?.neverOrdered ?? []).map((product) => ({
      sku: product.sku,
      name: product.name,
      family: product.familyName,
      day: dayLabel(product.receivedOn),
    })),
  );
  protected readonly asleep = computed<readonly DormantRow[]>(() =>
    (this.view()?.asleep ?? []).map((product) => ({
      sku: product.sku,
      name: product.name,
      family: product.familyName,
      day: dayLabel(product.lastOrderedOn),
    })),
  );

  protected readonly neverColumns: readonly FoldTableColumn<DormantRow>[] = [
    { key: 'name', label: 'Produit' },
    { key: 'family', label: 'Famille' },
    { key: 'day', label: 'Arrivé le' },
  ];
  protected readonly asleepColumns: readonly FoldTableColumn<DormantRow>[] = [
    { key: 'name', label: 'Produit' },
    { key: 'family', label: 'Famille' },
    { key: 'day', label: 'Dernière commande' },
  ];
  protected readonly rowKey = (row: DormantRow): string => row.sku;
  protected readonly neverEmpty = { title: 'Tous les produits servis ont été commandés.' };
  protected readonly asleepEmpty = { title: 'Aucun produit endormi sur ce seuil.' };

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const days = this.days();
    if (this.view() === null) {
      this.state.set('loading');
    }
    try {
      const view = await this.api.dormant(days);
      if (days === this.days()) {
        this.view.set(view);
        this.state.set('ready');
      }
    } catch {
      if (days === this.days()) {
        this.view.set(null);
        this.state.set('error');
      }
    }
  }

  protected chooseDays(value: string): void {
    const days = dormantDaysOf(value);
    if (days === null || days === this.days()) {
      return;
    }
    this.days.set(days);
    void this.load();
  }
}
