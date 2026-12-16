import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieShopStockLocationKind,
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldComboboxComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PageGestures } from '../../../purchasing/data/gestures';
import { CodeSearch } from '../../data/code-search';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { StockMovesService } from '../../data/stock-moves.service';
import { isPieceCount, STOCK_PIECES_MAX } from '../../data/stock-pieces';
import { activeBins } from '../../data/stock-places';
import { ScanField } from '../../scan/scan-field/scan-field';
import { StockPlacePicker } from '../../stock-place-picker/stock-place-picker';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { BinMoveListCard } from '../bin-move-list-card/bin-move-list-card';
import { BinMoveDraft } from '../data/bin-move-draft';
import { moveOptions } from '../data/bin-move-lines';

type LoadState = 'loading' | 'error' | 'ready';

/** Le transit n'a qu'une adresse : rien ne s'y range. */
const KINDS: readonly FolieShopStockLocationKind[] = ['warehouse', 'shop', 'online', 'quarantine'];

/**
 * **Le rangement** (`documentation/folie-shop/plan-stock.md`, § 5.2) : porter
 * des pièces d'une adresse à l'autre du même emplacement, au scan ou à la main.
 * La liste vit sur la page, et part en un geste.
 *
 * À l'ouverture : **2 appels** (les emplacements, le contenu du premier).
 */
@Component({
  selector: 'app-bin-moves-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BinMoveListCard,
    FoldButtonComponent,
    FoldCardComponent,
    FoldComboboxComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPageLayoutComponent,
    RouterLink,
    ScanField,
    StockPlacePicker,
    StockTabs,
  ],
  templateUrl: './bin-moves-page.html',
  styleUrl: './bin-moves-page.scss',
})
export class BinMovesPage {
  private readonly locationsApi = inject(StockLocationsService);
  private readonly levels = inject(StockLevelsService);
  private readonly moves = inject(StockMovesService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();
  protected readonly search = new CodeSearch();
  protected readonly gestures = new PageGestures();

  protected readonly kinds = KINDS;
  protected readonly max = STOCK_PIECES_MAX;
  protected readonly locationsState = signal<LoadState>('loading');
  protected readonly stockState = signal<LoadState>('loading');
  protected readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  private readonly stock = signal<readonly FolieShopStockWithBinsView[]>([]);
  private readonly chosenId = signal<string | null>(null);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));

  protected readonly location = computed(() => {
    const choices = this.locations().filter(({ kind }) => KINDS.includes(kind));
    return choices.find(({ id }) => id === this.chosenId()) ?? choices[0] ?? null;
  });
  private readonly bins = computed(() => {
    const location = this.location();
    return location === null ? [] : activeBins(location, this.locations());
  });
  protected readonly binOptions = computed(() =>
    this.bins().map(({ id, code }) => ({ value: id, label: code })),
  );

  /** Le rangement — public pour que la spec le joue sans le DOM de fold. */
  readonly draft = new BinMoveDraft(this.bins, this.stock);
  readonly sku = signal<string | null>(null);
  readonly quantity = signal<number | null>(1);
  protected readonly skuOptions = computed(() =>
    moveOptions(this.stock(), this.draft.lines(), this.draft.fromId()),
  );
  protected readonly scanLabel = computed(() => {
    if (this.draft.from() === null) {
      return 'Scanner l’adresse de départ';
    }
    return this.draft.to() === null ? 'Scanner l’adresse d’arrivée' : 'Scanner une pièce';
  });
  readonly canAdd = computed(() => {
    const quantity = this.quantity();
    return (
      this.draft.from() !== null &&
      this.draft.to() !== null &&
      this.draft.fromId() !== this.draft.toId() &&
      this.sku() !== null &&
      !this.gestures.busy() &&
      isPieceCount(quantity) &&
      quantity > 0
    );
  });
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.loadLocations();
    const locationId = computed(() => this.location()?.id ?? null);
    effect(() => {
      const id = locationId();
      if (id !== null) {
        untracked(() => void this.loadStock(id, 'loading'));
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

  /** Une liste commencée garde son emplacement : ailleurs, ses adresses n'existent pas. */
  chooseLocation(id: string | null): void {
    if (this.draft.lines().length === 0) {
      this.chosenId.set(id);
      this.draft.startOver();
      this.sku.set(null);
    }
  }

  protected reloadStock(): void {
    const location = this.location();
    if (location !== null) {
      void this.loadStock(location.id, 'loading');
    }
  }

  chooseFrom(id: string): void {
    this.draft.fromId.set(id);
    this.sku.set(null);
  }

  async scan(code: string): Promise<void> {
    if (this.gestures.busy()) {
      this.draft.refuse(`Le rangement s’enregistre. Scannez à nouveau ${code} dans un instant.`);
      return;
    }
    if (this.draft.scan(code)) {
      return;
    }
    const [trip, locationId] = [this.draft.trip(), this.location()?.id];
    const found = await this.search.find(code);
    if (locationId !== this.location()?.id) {
      this.draft.refuse(`${code} a été lu à un autre emplacement : il n’est pas dans la liste.`);
    } else if (found.kind === 'missed') {
      this.draft.refuse(found.message);
    } else {
      this.draft.put(found.sku, 1, trip);
    }
  }

  add(): void {
    const [sku, quantity] = [this.sku(), this.quantity()];
    if (sku !== null && quantity !== null && this.canAdd() && this.draft.put(sku, quantity)) {
      this.sku.set(null);
      this.quantity.set(1);
    }
  }

  async confirm(): Promise<void> {
    const location = this.location();
    const lines = this.draft.lines();
    if (location === null || lines.length === 0 || this.search.busy()) {
      return;
    }
    const payload = {
      locationId: location.id,
      lines: lines.map(({ sku, from, to, quantity }) => ({
        sku,
        fromBinId: from.id,
        toBinId: to.id,
        quantity,
      })),
    };
    const done = await this.gestures.run(
      'C’est rangé.',
      'Les pièces n’ont pas pu être rangées. La liste est gardée.',
      () =>
        sentOnce(this.intents, JSON.stringify(payload), (key) => this.moves.moveBins(payload, key)),
    );
    if (done) {
      this.draft.emptyList();
    }
    await this.loadStock(location.id, 'ready');
  }

  /** @param meanwhile après un geste, l'écran reste en place le temps de relire. */
  private async loadStock(locationId: string, meanwhile: LoadState): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.stockState.set(meanwhile);
    try {
      const stock = await this.levels.at(locationId);
      if (reading === this.reading) {
        this.stock.set(stock);
        this.stockState.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.stockState.set('error');
      }
    }
  }
}
