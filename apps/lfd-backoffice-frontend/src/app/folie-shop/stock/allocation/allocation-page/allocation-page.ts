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
  FolieShopAllocationDirection,
  FolieShopAllocationProposalLineView,
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
  MoveFolieShopAllocationPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { NotifyService } from '../../../../notify.service';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PageGestures } from '../../../purchasing/data/gestures';
import { articleName } from '../../data/article-name';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { StockMovesService } from '../../data/stock-moves.service';
import { ReplenishmentService } from '../../replenishment/data/replenishment.service';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { AllocationProposalCard } from '../allocation-proposal-card/allocation-proposal-card';
import { AllocationRequestCard } from '../allocation-request-card/allocation-request-card';
import {
  type AskedLine,
  restockLines,
  type TwoSides,
  twoSides,
  webStocks,
} from '../data/allocation-rows';

type LoadState = 'loading' | 'error' | 'ready';

const COLUMNS: readonly FoldTableColumn<TwoSides>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'warehouse', label: 'Disponible à l’entrepôt', numeric: true, value: (r) => r.warehouse },
  { key: 'web', label: 'Disponible au web', numeric: true, value: (row) => row.web },
];

/**
 * **Le stock du web** (`documentation/folie-shop/plan-stock.md`, § 5.1, § 5.7) :
 * donner des pièces d'un entrepôt à la boutique en ligne qu'il héberge, ou les
 * reprendre. On demande, le serveur propose les adresses, on confirme. Rien
 * n'est écrit avant, et le geste inverse l'annule.
 *
 * À l'ouverture : **3 appels** (les emplacements, le stock de chaque côté).
 * Venu du réassort (`?reassort=`, la boutique en ligne), 1 de plus : la demande
 * se remplit de ce qui est proposé à cet instant (§ 10.1).
 */
@Component({
  selector: 'app-allocation-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AllocationProposalCard,
    AllocationRequestCard,
    FoldButtonComponent,
    FoldCardComponent,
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
  templateUrl: './allocation-page.html',
  styleUrl: './allocation-page.scss',
})
export class AllocationPage {
  private readonly locationsApi = inject(StockLocationsService);
  private readonly levels = inject(StockLevelsService);
  private readonly moves = inject(StockMovesService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly replenishment = inject(ReplenishmentService);
  private readonly intents = new GestureIntents();
  protected readonly gestures = new PageGestures();

  /** Le paramètre `?reassort=` de l'URL : la boutique en ligne à remonter. */
  readonly reassort = input<string>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: TwoSides): string => row.sku;
  protected readonly locationsState = signal<LoadState>('loading');
  protected readonly stockState = signal<LoadState>('loading');
  private readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  private readonly warehouseStock = signal<readonly FolieShopStockWithBinsView[]>([]);
  private readonly webStock = signal<readonly FolieShopStockWithBinsView[]>([]);
  private readonly chosenId = signal<string | null>(null);
  protected readonly proposing = signal(false);

  readonly direction = signal<FolieShopAllocationDirection>('allocate');
  readonly lines = signal<readonly AskedLine[]>([]);
  readonly proposal = signal<readonly FolieShopAllocationProposalLineView[] | null>(null);

  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly choices = computed(() => webStocks(this.locations()));
  protected readonly chosen = computed(() => {
    const choices = this.choices();
    const wanted = this.chosenId() ?? this.reassort();
    return choices.find(({ online }) => online.id === wanted) ?? choices[0] ?? null;
  });
  protected readonly options = computed(() =>
    this.choices().map(({ online, warehouse }) => ({
      value: online.id,
      label: `${warehouse.name} — pour ${online.name}`,
    })),
  );
  protected readonly sides = computed(() => twoSides(this.warehouseStock(), this.webStock()));
  protected readonly source = computed(() =>
    this.direction() === 'allocate' ? this.warehouseStock() : this.webStock(),
  );
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;
  private filled = false;

  constructor() {
    void this.loadLocations();
    effect(() => {
      if (this.chosen() !== null) {
        untracked(() => {
          this.restart();
          void this.loadStock().then(() => this.fillFromReplenishment());
        });
      }
    });
    // Une demande changée n'est plus celle que le serveur a chiffrée.
    effect(() => {
      this.direction();
      this.lines();
      untracked(() => this.proposal.set(null));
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

  choose(onlineId: string): void {
    this.chosenId.set(onlineId);
  }

  async loadStock(): Promise<void> {
    const chosen = this.chosen();
    if (chosen === null) {
      return;
    }
    this.reading += 1;
    const reading = this.reading;
    this.stockState.set('loading');
    try {
      const [warehouse, web] = await Promise.all([
        this.levels.at(chosen.warehouse.id),
        this.levels.at(chosen.online.id),
      ]);
      if (reading === this.reading) {
        this.warehouseStock.set(warehouse);
        this.webStock.set(web);
        this.stockState.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.stockState.set('error');
      }
    }
  }

  /** Une fois : une demande déjà remplie, ou déjà envoyée, ne se réécrit pas. */
  private async fillFromReplenishment(): Promise<void> {
    const onlineId = this.chosen()?.online.id;
    if (this.filled || onlineId === undefined || onlineId !== this.reassort() || !this.canWrite()) {
      return;
    }
    this.filled = true;
    try {
      const lines = restockLines(await this.replenishment.proposals(), onlineId);
      if (this.chosen()?.online.id === onlineId && this.lines().length === 0) {
        this.lines.set(lines);
      }
    } catch (error) {
      this.notify.refused(error, 'Le réassort proposé n’a pas pu être lu : choisissez les pièces.');
    }
  }

  async propose(): Promise<void> {
    const online = this.chosen()?.online;
    const [direction, lines] = [this.direction(), this.lines()];
    if (online === undefined || lines.length === 0 || this.proposing()) {
      return;
    }
    this.proposing.set(true);
    try {
      const proposal = await this.moves.propose({ onlineLocationId: online.id, direction, lines });
      if (lines === this.lines() && direction === this.direction()) {
        this.proposal.set(proposal);
      }
    } catch (error) {
      this.notify.refused(error, 'La proposition n’a pas pu être lue.');
    } finally {
      this.proposing.set(false);
    }
  }

  async confirm(lines: MoveFolieShopAllocationPayload['lines']): Promise<void> {
    const online = this.chosen()?.online;
    if (online === undefined) {
      return;
    }
    const payload = { onlineLocationId: online.id, direction: this.direction(), lines };
    const done = await this.gestures.run(
      payload.direction === 'allocate'
        ? 'C’est fait : ces pièces peuvent se vendre en ligne.'
        : 'C’est fait : ces pièces sont revenues à l’entrepôt.',
      'Les pièces n’ont pas pu changer de côté.',
      () =>
        sentOnce(this.intents, JSON.stringify(payload), (key) => this.moves.allocate(payload, key)),
    );
    if (done) {
      this.restart();
      await this.loadStock();
    }
  }

  private restart(): void {
    this.lines.set([]);
    this.proposal.set(null);
  }
}
