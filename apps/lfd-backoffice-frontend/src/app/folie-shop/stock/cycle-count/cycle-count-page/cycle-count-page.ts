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
import { Router, RouterLink } from '@angular/router';
import type {
  FolieShopCountCadenceView,
  FolieShopCycleCountLineView,
  FolieShopCycleCountListView,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { instantDayLabel } from '../../../data/day-label';
import { PageGestures } from '../../../purchasing/data/gestures';
import { CountReminder } from '../../counts/count-reminder/count-reminder';
import { articleName } from '../../data/article-name';
import { StockLocationsService } from '../../data/stock-locations.service';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import {
  CountCadencePanel,
  type CountCadencePanelData,
} from '../count-cadence-panel/count-cadence-panel';
import { CycleCountService } from '../data/cycle-count.service';
import { frequencyLabel, lastCountLabel, progressLabel } from '../data/cycle-count-words';

type Line = FolieShopCycleCountLineView;

/** La liste du jour et les fréquences qui l'expliquent, lues ensemble. */
interface Today {
  readonly list: FolieShopCycleCountListView;
  readonly cadence: FolieShopCountCadenceView;
}

/**
 * **Ce qu'il faut compter aujourd'hui** dans un entrepôt
 * (`documentation/folie-shop/plan-stock.md`, § 10.4) : on coche, on ouvre
 * l'inventaire. L'entrepôt est dans l'URL (`?entrepot=`).
 *
 * À l'ouverture : **3 appels** (les emplacements, la liste du jour, les
 * fréquences), 2 par entrepôt choisi. Après un refus, la liste se relit : un
 * autre inventaire a pu la prendre.
 */
@Component({
  selector: 'app-cycle-count-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CountReminder,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
    StockTabs,
  ],
  templateUrl: './cycle-count-page.html',
  styleUrl: './cycle-count-page.scss',
})
export class CycleCountPage {
  private readonly api = inject(CycleCountService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
  protected readonly gestures = new PageGestures();

  /** Le paramètre `?entrepot=` de l'URL. */
  readonly entrepot = input<string>();

  protected readonly rowKey = (row: Line): string => row.sku;
  protected readonly selectionLabel = (row: Line): string =>
    `Compter ${row.sku}, ${articleName(row.article)}`;
  protected readonly locationsState = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly warehouses = signal<readonly FolieShopStockLocationView[]>([]);
  protected readonly today = signal<Today | null>(null);
  protected readonly failure = signal<string | null>(null);
  /** Les références cochées — public pour que la spec joue le geste sans le DOM de fold. */
  readonly picked = signal<ReadonlySet<string | number>>(new Set());

  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly warehouse = computed(() => {
    const warehouses = this.warehouses();
    return warehouses.find(({ id }) => id === this.entrepot()) ?? warehouses[0] ?? null;
  });
  private readonly warehouseId = computed(() => this.warehouse()?.id ?? null);
  protected readonly options = computed(() =>
    this.warehouses().map(({ id, name }) => ({ value: id, label: name })),
  );
  protected readonly lines = computed(() => this.today()?.list.lines ?? []);
  protected readonly progress = computed(() => {
    const today = this.today();
    return today === null ? null : progressLabel(today.list);
  });
  protected readonly allPicked = computed(() => this.picked().size === this.lines().length);
  protected readonly openLabel = computed(() => {
    const count = this.picked().size;
    return count === 0
      ? 'Ouvrir l’inventaire'
      : `Ouvrir l’inventaire de ${String(count)} ${count > 1 ? 'articles' : 'article'}`;
  });
  protected readonly columns = computed<readonly FoldTableColumn<Line>[]>(() => {
    const cadence = this.today()?.cadence;
    return [
      { key: 'name', label: 'Article' },
      { key: 'sku', label: 'Référence', value: (row) => row.sku },
      { key: 'last', label: 'Dernier comptage', value: lastCountLabel },
      {
        key: 'frequency',
        label: 'Se compte',
        value: (row) => (cadence === undefined ? '—' : frequencyLabel(row.itemClass, cadence)),
      },
      { key: 'pieces', label: 'Stock connu', numeric: true, value: (row) => row.pieces },
    ];
  });
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.loadLocations();
    effect(() => {
      const id = this.warehouseId();
      if (id !== null) {
        untracked(() => void this.load(id));
      }
    });
  }

  async loadLocations(): Promise<void> {
    this.locationsState.set('loading');
    try {
      const locations = await this.locationsApi.list('active');
      this.warehouses.set(locations.filter(({ kind }) => kind === 'warehouse'));
      this.locationsState.set('ready');
    } catch {
      this.locationsState.set('error');
    }
  }

  async reload(): Promise<void> {
    const id = this.warehouseId();
    if (id !== null) {
      await this.load(id);
    }
  }

  async choose(entrepot: string): Promise<void> {
    await this.router.navigate(['/folie-shop/stock/a-compter'], { queryParams: { entrepot } });
  }

  toggleAll(): void {
    this.picked.set(this.allPicked() ? new Set() : new Set(this.lines().map(({ sku }) => sku)));
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected nameOf(row: Line): string {
    return articleName(row.article);
  }

  protected doubtOf({ doubt }: Line): string | null {
    return doubt === null
      ? null
      : `Étagère ${doubt.binCode} trouvée vide le ${instantDayLabel(doubt.raisedAt)}`;
  }

  async open(): Promise<void> {
    const warehouseId = this.warehouseId();
    const skus = this.lines()
      .map(({ sku }) => sku)
      .filter((sku) => this.picked().has(sku));
    if (warehouseId === null || skus.length === 0 || this.gestures.busy()) {
      return;
    }
    const payload = { warehouseId, skus };
    let countId = '';
    const done = await this.gestures.run(
      'Inventaire ouvert.',
      'L’inventaire n’a pas pu être ouvert.',
      async () => {
        const { id } = await sentOnce(this.intents, JSON.stringify(payload), (key) =>
          this.api.open(payload, key),
        );
        countId = id;
      },
    );
    if (done) {
      await this.router.navigate(['/folie-shop/stock/inventaires', countId]);
    } else {
      await this.load(warehouseId);
    }
  }

  async setCadence(): Promise<void> {
    const today = this.today();
    if (today === null) {
      return;
    }
    const changed = await this.panels.open<CountCadencePanelData, FolieShopCountCadenceView>(
      CountCadencePanel,
      { data: { cadence: today.cadence } },
    ).closed;
    if (changed !== undefined) {
      await this.reload();
    }
  }

  /** Les cases cochées survivent à une relecture, pour les articles encore à compter. */
  private async load(warehouseId: string): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.today.set(null);
    this.failure.set(null);
    try {
      const [list, cadence] = await Promise.all([this.api.today(warehouseId), this.api.cadence()]);
      if (reading === this.reading) {
        const due = new Set(list.lines.map(({ sku }) => sku));
        this.picked.update((picked) => new Set([...picked].filter((sku) => due.has(String(sku)))));
        this.today.set({ list, cadence });
      }
    } catch (error) {
      if (reading === this.reading) {
        this.failure.set(httpErrorMessage(error, 'Le serveur ne répond pas.'));
      }
    }
  }
}
