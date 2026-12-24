import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  DEFAULT_BASKET_GRAIN,
  type BasketClientele,
  type BasketGrain,
  type ProductSalesTrendView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInfoComponent,
  FoldLoadingStateComponent,
  FoldSelectComponent,
  FoldViewToggleComponent,
} from 'fold-ng';

import { Chart } from '../../../shared/chart/chart';
import {
  BASKET_GRAIN_OPTIONS,
  basketGrainOf,
  familyColorsOf,
  familyKeyOf,
} from '../../chiffre-d-affaires/panier/basket-format';
import { salesTrendOption, trendSeriesOf } from '../product-insight-charts';
import { ProductSalesService } from '../product-sales.service';

type LoadState = 'loading' | 'error' | 'ready';

/** La valeur de « Toutes les familles » dans la liste. */
const ALL_FAMILIES = 'all';

/**
 * **Les ventes dans le temps** : les familles, puis les produits de celle qu'on
 * choisit. Tout arrive en une lecture : changer de famille n'interroge rien.
 */
@Component({
  selector: 'app-product-trend-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Chart,
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInfoComponent,
    FoldLoadingStateComponent,
    FoldSelectComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './product-trend-card.html',
  styleUrl: './product-trend-card.scss',
})
export class ProductTrendCard {
  private readonly api = inject(ProductSalesService);

  readonly clientele = input<BasketClientele | null>(null);
  readonly picked = output<string>();

  protected readonly all = ALL_FAMILIES;
  protected readonly grainOptions = BASKET_GRAIN_OPTIONS;
  protected readonly grain = signal<BasketGrain>(DEFAULT_BASKET_GRAIN);
  private readonly chosenFamily = signal<string | null>(null);
  protected readonly state = signal<LoadState>('loading');
  private readonly view = signal<ProductSalesTrendView | null>(null);
  /** Le rang de la dernière demande : une réponse plus ancienne se jette. */
  private ask = 0;

  protected readonly families = computed(() =>
    (this.view()?.families ?? []).map(({ familyId, name }) => ({
      key: familyKeyOf(familyId),
      name,
    })),
  );
  /** Une famille sans vente sur la fenêtre montrée revient à toutes. */
  protected readonly family = computed(() => {
    const chosen = this.chosenFamily();
    return this.families().some((family) => family.key === chosen) ? chosen : null;
  });
  protected readonly chart = computed(() => {
    const view = this.view();
    if (view === null || view.products.length === 0) {
      return null;
    }
    const series = trendSeriesOf(view, this.family(), familyColorsOf(view.families));
    return salesTrendOption(view, series);
  });

  constructor() {
    effect(() => {
      this.grain();
      this.clientele();
      untracked(() => void this.load());
    });
  }

  protected async load(): Promise<void> {
    const ask = ++this.ask;
    // Le graphe affiché reste pendant qu'un autre réglage se charge.
    if (this.view() === null) {
      this.state.set('loading');
    }
    try {
      const view = await this.api.trend(this.grain(), this.clientele());
      if (ask === this.ask) {
        this.view.set(view);
        this.state.set('ready');
      }
    } catch {
      if (ask === this.ask) {
        this.view.set(null);
        this.state.set('error');
      }
    }
  }

  protected chooseGrain(value: string): void {
    this.grain.set(basketGrainOf(value) ?? this.grain());
  }

  protected chooseFamily(value: string): void {
    this.chosenFamily.set(value === ALL_FAMILIES ? null : value);
  }

  /** Une couche est une famille, puis un produit quand une famille est ouverte. */
  protected pick(key: string): void {
    if (this.family() === null) {
      this.chosenFamily.set(key);
    } else {
      this.picked.emit(key);
    }
  }
}
