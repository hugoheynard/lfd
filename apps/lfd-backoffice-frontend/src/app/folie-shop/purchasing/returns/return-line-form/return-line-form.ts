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
import type {
  FolieShopStockLocationKind,
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
  FolieShopSupplierReturnReason,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldComboboxComponent,
  FoldEmptyStateComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { namedSku } from '../../../stock/data/article-name';
import { StockLevelsService } from '../../../stock/data/stock-levels.service';
import { StockLocationsService } from '../../../stock/data/stock-locations.service';
import { StockPlacePicker } from '../../../stock/stock-place-picker/stock-place-picker';
import { PageGestures } from '../../data/gestures';
import { piecesLabel } from '../../data/order-words';
import { RETURN_REASON_OPTIONS } from '../data/return-words';
import { SupplierReturnsService } from '../data/supplier-returns.service';

/** Des pièces en route n'ont pas d'étagère d'où partir. */
const KINDS: readonly FolieShopStockLocationKind[] = ['quarantine', 'warehouse', 'shop', 'online'];

/**
 * **Ce qui repart, et d'où** (`plan-stock.md`, § 4.8) : une adresse, un
 * article qu'elle tient, combien, pourquoi. Redonner un article à la même
 * adresse remplace sa ligne. La carte ne monte ce formulaire que sous
 * `folie_shop_stock:read` : les adresses et leur contenu sont sous ce droit.
 *
 * **1 appel** à l'ouverture (les emplacements), 1 par emplacement choisi.
 */
@Component({
  selector: 'app-return-line-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldComboboxComponent,
    FoldEmptyStateComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    StockPlacePicker,
  ],
  templateUrl: './return-line-form.html',
  styleUrl: './return-line-form.scss',
})
export class ReturnLineForm {
  private readonly api = inject(SupplierReturnsService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly levels = inject(StockLevelsService);
  protected readonly gestures = new PageGestures();

  readonly returnId = input.required<string>();
  /** Le retour est à relire. */
  readonly changed = output();

  protected readonly kinds = KINDS;
  protected readonly reasonOptions = RETURN_REASON_OPTIONS;
  protected readonly locationsState = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly stockState = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  private readonly stock = signal<readonly FolieShopStockWithBinsView[]>([]);

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly locationId = signal<string | null>(null);
  readonly binId = signal<string | null>(null);
  readonly sku = signal<string | null>(null);
  readonly pieces = signal<number | null>(null);
  readonly reason = signal<FolieShopSupplierReturnReason | null>(null);

  /** Ce que l'adresse tient pour cet emplacement, promis compris : le serveur compte le libre au départ. */
  readonly skuOptions = computed(() => {
    const binId = this.binId();
    return this.stock()
      .flatMap(({ sku, article, bins }) =>
        bins
          .filter((bin) => bin.binId === binId && bin.quantity > 0)
          .map(({ quantity }) => ({
            value: sku,
            label: `${namedSku(sku, article)} — ${piecesLabel(quantity)}`,
          })),
      )
      .sort((a, b) => a.value.localeCompare(b.value, 'fr'));
  });
  readonly canSubmit = computed(
    () =>
      this.locationId() !== null &&
      this.binId() !== null &&
      this.sku() !== null &&
      (this.pieces() ?? 0) > 0 &&
      this.reason() !== null &&
      !this.gestures.busy(),
  );
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.loadLocations();
    effect(() => {
      const id = this.locationId();
      if (id !== null) {
        untracked(() => void this.loadStock(id));
      }
    });
    // Un autre endroit tient d'autres pièces.
    effect(() => {
      this.binId();
      untracked(() => this.sku.set(null));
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

  async loadStock(locationId: string): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.stockState.set('loading');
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

  async submit(): Promise<void> {
    const [locationId, binId, sku] = [this.locationId(), this.binId(), this.sku()];
    const [pieces, reason] = [this.pieces(), this.reason()];
    if (
      locationId === null ||
      binId === null ||
      sku === null ||
      pieces === null ||
      reason === null ||
      !this.canSubmit()
    ) {
      return;
    }
    const done = await this.gestures.run(
      `${sku} : ${piecesLabel(pieces)} à renvoyer.`,
      'La ligne n’a pas pu être enregistrée.',
      () => this.api.setLine(this.returnId(), { sku, locationId, binId, pieces, reason }),
    );
    if (done) {
      this.sku.set(null);
      this.pieces.set(null);
      this.changed.emit();
    }
  }
}
