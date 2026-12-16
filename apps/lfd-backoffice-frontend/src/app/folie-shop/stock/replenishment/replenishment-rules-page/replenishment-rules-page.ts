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
  FolieShopReplenishmentRuleView,
  FolieShopStockLocationKind,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { PageGestures } from '../../../purchasing/data/gestures';
import { articleName } from '../../data/article-name';
import { StockLocationsService } from '../../data/stock-locations.service';
import { StockPlacePicker } from '../../stock-place-picker/stock-place-picker';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { ReplenishmentService, RULES_MAX } from '../data/replenishment.service';
import {
  ReplenishmentRulePanel,
  type ReplenishmentRulePanelData,
} from '../replenishment-rule-panel/replenishment-rule-panel';

type Rule = FolieShopReplenishmentRuleView;
type LoadState = 'loading' | 'error' | 'ready';

/** Un seuil se pose là où l'on vend. */
const SELLING_KINDS: readonly FolieShopStockLocationKind[] = ['shop', 'online'];

/**
 * **Les seuils de réassort** d'un point de vente
 * (`documentation/folie-shop/plan-stock.md`, § 10.1) : en poser, en corriger,
 * en retirer. Le point de vente est dans l'URL (`?emplacement=`).
 *
 * À l'ouverture : **2 appels** (les emplacements, les seuils du premier point
 * de vente), 1 par point de vente choisi et après chaque geste.
 */
@Component({
  selector: 'app-replenishment-rules-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
    StockPlacePicker,
    StockTabs,
  ],
  templateUrl: './replenishment-rules-page.html',
  styleUrl: './replenishment-rules-page.scss',
})
export class ReplenishmentRulesPage {
  private readonly api = inject(ReplenishmentService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  protected readonly gestures = new PageGestures();

  /** Le paramètre `?emplacement=` de l'URL. */
  readonly emplacement = input<string>();

  protected readonly sellingKinds = SELLING_KINDS;
  protected readonly withdrawMax = RULES_MAX;
  protected readonly rowKey = (row: Rule): string => row.sku;
  protected readonly selectionLabel = (row: Rule): string => `Choisir ${row.sku}`;
  protected readonly locationsState = signal<LoadState>('loading');
  protected readonly rulesState = signal<LoadState>('loading');
  protected readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  protected readonly rules = signal<readonly Rule[]>([]);
  /** Les références cochées — public pour que la spec joue le geste sans le DOM de fold. */
  readonly picked = signal<ReadonlySet<string | number>>(new Set());

  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly location = computed(() => {
    const selling = this.locations().filter(({ kind }) => SELLING_KINDS.includes(kind));
    return selling.find(({ id }) => id === this.emplacement()) ?? selling[0] ?? null;
  });
  private readonly locationId = computed(() => this.location()?.id ?? null);
  protected readonly columns = computed<readonly FoldTableColumn<Rule>[]>(() => [
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
    { key: 'minimum', label: 'Minimum', numeric: true, value: (row) => row.minimum },
    { key: 'target', label: 'Cible', numeric: true, value: (row) => row.target },
    ...(this.canWrite() ? [{ key: 'actions', label: 'Actions' }] : []),
  ]);
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.loadLocations();
    effect(() => {
      const id = this.locationId();
      if (id !== null) {
        untracked(() => void this.loadRules(id));
      }
    });
  }

  async loadLocations(): Promise<void> {
    this.locationsState.set('loading');
    try {
      this.locations.set(await this.locationsApi.list('active'));
      this.locationsState.set('ready');
    } catch {
      this.locationsState.set('error');
    }
  }

  async reload(): Promise<void> {
    const id = this.locationId();
    if (id !== null) {
      await this.loadRules(id);
    }
  }

  async choose(emplacement: string | null): Promise<void> {
    await this.router.navigate(['/folie-shop/stock/seuils'], { queryParams: { emplacement } });
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected ruleOf(row: Rule): Rule {
    return row;
  }

  /** @param rule le seuil à corriger ; `null` : en poser de nouveaux. */
  async edit(rule: Rule | null): Promise<void> {
    const location = this.location();
    if (location === null) {
      return;
    }
    const warehouses = this.locations().filter(({ kind }) => kind === 'warehouse');
    const done = await this.panels.open<ReplenishmentRulePanelData, true>(ReplenishmentRulePanel, {
      data: { location, rule, sourceIds: [location, ...warehouses].map(({ id }) => id) },
    }).closed;
    if (done === true) {
      await this.reload();
    }
  }

  async withdraw(): Promise<void> {
    const locationId = this.locationId();
    const skus = this.rules()
      .map(({ sku }) => sku)
      .filter((sku) => this.picked().has(sku));
    if (locationId === null || skus.length === 0 || skus.length > RULES_MAX) {
      return;
    }
    const done = await this.gestures.run(
      skus.length === 1 ? 'Seuil retiré.' : 'Seuils retirés.',
      'Les seuils n’ont pas pu être retirés.',
      () => this.api.withdraw({ locationId, skus }),
    );
    if (done) {
      await this.reload();
    }
  }

  private async loadRules(locationId: string): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.rulesState.set('loading');
    this.picked.set(new Set());
    try {
      const rules = await this.api.rules(locationId);
      if (reading === this.reading) {
        this.rules.set(rules);
        this.rulesState.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.rulesState.set('error');
      }
    }
  }
}
