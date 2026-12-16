import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type {
  DeclareFolieShopWriteOffPayload,
  FolieShopStockLocationKind,
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
  FolieShopWriteOffReason,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldComboboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
  FoldTextareaComponent,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PanelGesture } from '../../../purchasing/data/gestures';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { CodeSearch } from '../../data/code-search';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { isPieceCount, STOCK_PIECES_MAX } from '../../data/stock-pieces';
import { activeBins } from '../../data/stock-places';
import { ScanField } from '../../scan/scan-field/scan-field';
import { StockPlacePicker } from '../../stock-place-picker/stock-place-picker';
import { type LostLine, lostKey, WriteOffDraft } from '../data/write-off-draft';
import { WRITE_OFF_REASON_LABELS, WRITE_OFF_REASON_OPTIONS } from '../data/write-off-words';
import { WriteOffsService } from '../data/write-offs.service';

type LoadState = 'loading' | 'error' | 'ready';

/** Une pièce perdue en route se constate en réceptionnant son transfert (§ 5.7). */
const KINDS: readonly FolieShopStockLocationKind[] = ['warehouse', 'shop', 'online', 'quarantine'];
/** Ce que l'agrégat garde (`TEXT_MAX_LENGTH`, vérifié le 2026-12-15). */
const NOTE_MAX = 500;

/**
 * **Déclarer une perte** (`documentation/folie-shop/plan-stock.md`, § 5.8) : où,
 * quoi, pourquoi. La liste vit sur la page, et part en un geste.
 *
 * **1 appel** à l'ouverture (les emplacements), 1 par emplacement choisi.
 */
@Component({
  selector: 'app-declare-write-off-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldComboboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPageLayoutComponent,
    FoldTextareaComponent,
    RouterLink,
    ScanField,
    StockPlacePicker,
  ],
  templateUrl: './declare-write-off-page.html',
  styleUrl: './declare-write-off-page.scss',
})
export class DeclareWriteOffPage {
  private readonly api = inject(WriteOffsService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly levels = inject(StockLevelsService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();
  private readonly search = new CodeSearch();

  protected readonly kinds = KINDS;
  protected readonly max = STOCK_PIECES_MAX;
  protected readonly reasonOptions = WRITE_OFF_REASON_OPTIONS;
  protected readonly locationsState = signal<LoadState>('loading');
  protected readonly stockState = signal<LoadState>('loading');
  protected readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  private readonly stock = signal<readonly FolieShopStockWithBinsView[]>([]);

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly locationId = signal<string | null>(null);
  readonly reason = signal<FolieShopWriteOffReason | null>(null);
  readonly note = signal('');
  readonly sku = signal<string | null>(null);
  readonly quantity = signal<number | null>(1);

  protected readonly location = computed(
    () => this.locations().find(({ id }) => id === this.locationId()) ?? null,
  );
  private readonly bins = computed(() => {
    const location = this.location();
    return location === null ? [] : activeBins(location, this.locations());
  });
  protected readonly binOptions = computed(() =>
    this.bins().map(({ id, code }) => ({ value: id, label: code })),
  );
  readonly draft = new WriteOffDraft(this.bins, this.stock);
  protected readonly scanLabel = computed(() => {
    const bin = this.draft.bin();
    return bin === null ? 'Scanner une adresse' : `Scanner une pièce perdue en ${bin.code}`;
  });
  protected readonly canAdd = computed(() => {
    const quantity = this.quantity();
    return this.sku() !== null && isPieceCount(quantity) && quantity > 0 && !this.gesture.busy();
  });

  protected readonly columns: readonly FoldTableColumn<LostLine>[] = [
    { key: 'bin', label: 'Adresse', value: (line) => line.bin.code },
    { key: 'sku', label: 'Référence', value: (line) => line.sku },
    { key: 'name', label: 'Article', value: (line) => this.draft.nameOf(line.sku) },
    { key: 'quantity', label: 'Pièces', numeric: true, value: (line) => line.quantity },
    { key: 'actions', label: 'Actions' },
  ];
  protected readonly rowKey = lostKey;
  protected readonly noteErrors = computed(() =>
    this.note().trim().length > NOTE_MAX
      ? [{ kind: 'note', message: `${String(NOTE_MAX)} caractères au plus.` }]
      : [],
  );
  /** Ce qui manque pour déclarer, dans les mots de l'écran. */
  readonly blockers = computed<readonly string[]>(() => [
    ...(this.search.busy() ? ['Un code-barres se cherche encore.'] : []),
    ...(this.draft.lines().length === 0 ? ['Ajoutez au moins une pièce.'] : []),
    ...(this.reason() === null ? ['Choisissez un motif.'] : []),
    ...(this.reason() === 'other' && this.note().trim() === ''
      ? ['Le motif « Autre » s’explique : écrivez ce qui est arrivé.']
      : []),
    ...(this.noteErrors().length > 0 ? ['Raccourcissez ce qui est arrivé.'] : []),
  ]);
  protected readonly recap = computed(() => {
    const reason = this.reason();
    return `${piecesLabel(this.draft.pieces())}, ${this.location()?.name ?? ''}, motif « ${reason === null ? '' : WRITE_OFF_REASON_LABELS[reason]} ». Elles sortent du stock aussitôt, ou après l’accord d’une autre personne si la perte est importante.`;
  });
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
  }

  /** Une liste commencée garde son emplacement : ailleurs, ses adresses n'existent pas. */
  chooseLocation(id: string | null): void {
    if (this.draft.lines().length === 0) {
      this.draft.startOver();
      this.sku.set(null);
      this.locationId.set(id);
    }
  }

  chooseBin(id: string): void {
    this.draft.binId.set(id);
    this.sku.set(null);
  }

  async scan(code: string): Promise<void> {
    if (this.gesture.busy()) {
      this.draft.refuse(`La perte s’enregistre : ${code} n’y est pas.`);
      return;
    }
    if (this.draft.scan(code)) {
      return;
    }
    const [bin, location] = [this.draft.bin(), this.locationId()];
    const found = await this.search.find(code);
    if (location !== this.locationId()) {
      this.draft.refuse(`${code} a été lu à un autre emplacement : il n’est pas dans la liste.`);
    } else if (found.kind === 'missed') {
      this.draft.refuse(found.message);
    } else {
      this.draft.put(found.sku, 1, bin);
    }
  }

  add(): void {
    const [sku, quantity] = [this.sku(), this.quantity()];
    if (sku !== null && quantity !== null && this.canAdd() && this.draft.put(sku, quantity)) {
      this.sku.set(null);
      this.quantity.set(1);
    }
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected lineOf(line: LostLine): LostLine {
    return line;
  }

  async declare(): Promise<void> {
    const [location, reason] = [this.location(), this.reason()];
    if (location === null || reason === null || this.blockers().length > 0) {
      return;
    }
    const note = this.note().trim();
    const payload: DeclareFolieShopWriteOffPayload = {
      locationId: location.id,
      reason,
      note: note === '' ? null : note,
      lines: this.draft.lines().map(({ bin, sku, quantity }) => ({ binId: bin.id, sku, quantity })),
    };
    await this.gesture.run('La perte n’a pas pu être déclarée. La liste est gardée.', async () => {
      const { id } = await sentOnce(this.intents, JSON.stringify(payload), (key) =>
        this.api.declare(payload, key),
      );
      this.notify.success('Perte déclarée.');
      await this.router.navigate(['/folie-shop/stock/pertes', id]);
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
}
