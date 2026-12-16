import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type {
  FolieShopReturnVerdict,
  FolieShopStockLocationKind,
  FolieShopStockLocationView,
  RecordFolieShopCustomerReturnPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PanelGesture } from '../../../purchasing/data/gestures';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName } from '../../data/article-name';
import { CodeSearch } from '../../data/code-search';
import { StockLocationsService } from '../../data/stock-locations.service';
import { isPieceCount, STOCK_PIECES_MAX } from '../../data/stock-pieces';
import { OnlineShopNotice } from '../../online/online-shop-notice/online-shop-notice';
import { ScanField } from '../../scan/scan-field/scan-field';
import { StockPlacePicker } from '../../stock-place-picker/stock-place-picker';
import { CustomerReturnsService } from '../data/customer-returns.service';
import {
  RETURN_LINES_MAX,
  ReturnDraft,
  type ReturnedLine,
  returnedKey,
} from '../data/return-draft';
import { VERDICT_LABELS, VERDICT_OPTIONS } from '../data/return-verdicts';

/** Un retour se contrôle à un entrepôt. */
const KINDS: readonly FolieShopStockLocationKind[] = ['warehouse'];
/** Ce que le serveur garde (`REFERENCE_MAX`, vérifié le 2026-12-16). */
const REFERENCE_MAX = 200;

const COLUMNS: readonly FoldTableColumn<ReturnedLine>[] = [
  { key: 'sku', label: 'Référence', value: (line) => line.sku },
  { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
  { key: 'verdict', label: 'État', value: (line) => VERDICT_LABELS[line.verdict] },
  { key: 'quantity', label: 'Pièces', numeric: true, value: (line) => line.quantity },
  { key: 'actions', label: 'Actions' },
];

/**
 * **Enregistrer un retour client** (`documentation/folie-shop/plan-stock.md`,
 * § 7.3) : la ligne de commande, l'entrepôt, et chaque pièce avec son verdict.
 * Aucune lecture ne dit ce que la ligne avait vendu : le serveur le juge à
 * l'envoi, et la liste est gardée s'il refuse.
 *
 * **1 appel** à l'ouverture (les emplacements), 1 par pièce lue ou écrite.
 */
@Component({
  selector: 'app-record-return-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPageLayoutComponent,
    OnlineShopNotice,
    RouterLink,
    ScanField,
    StockPlacePicker,
  ],
  templateUrl: './record-return-page.html',
  styleUrl: './record-return-page.scss',
})
export class RecordReturnPage {
  private readonly api = inject(CustomerReturnsService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
  private readonly search = new CodeSearch();
  protected readonly gesture = new PanelGesture();

  protected readonly kinds = KINDS;
  protected readonly max = STOCK_PIECES_MAX;
  protected readonly columns = COLUMNS;
  protected readonly rowKey = returnedKey;
  protected readonly labels = VERDICT_LABELS;
  protected readonly verdictOptions = VERDICT_OPTIONS;
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly locations = signal<readonly FolieShopStockLocationView[]>([]);

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly orderLineRef = signal('');
  readonly warehouseId = signal<string | null>(null);
  readonly binId = signal<string | null>(null);
  readonly verdict = signal<FolieShopReturnVerdict>('restocked');
  readonly code = signal('');
  readonly quantity = signal<number | null>(1);
  readonly draft = new ReturnDraft();

  protected readonly scanLabel = computed(
    () => `Scanner une pièce, état « ${VERDICT_LABELS[this.verdict()]} »`,
  );
  protected readonly canAdd = computed(() => {
    const quantity = this.quantity();
    return (
      this.code().trim() !== '' && isPieceCount(quantity) && quantity > 0 && !this.gesture.busy()
    );
  });
  protected readonly referenceErrors = computed(() =>
    this.orderLineRef().trim().length > REFERENCE_MAX
      ? [{ kind: 'reference', message: `${String(REFERENCE_MAX)} caractères au plus.` }]
      : [],
  );
  /** Des pièces abîmées demandent une quarantaine dans cet entrepôt. */
  private readonly quarantineMissing = computed(
    () =>
      this.warehouseId() !== null &&
      this.draft.lines().some(({ verdict }) => verdict === 'damaged') &&
      !this.locations().some(
        ({ kind, hostedInId }) => kind === 'quarantine' && hostedInId === this.warehouseId(),
      ),
  );
  /** Ce qui manque pour enregistrer, dans les mots de l'écran. */
  readonly blockers = computed<readonly string[]>(() => [
    ...(this.orderLineRef().trim() === '' ? ['Écrivez la référence de la ligne de commande.'] : []),
    ...(this.referenceErrors().length > 0 ? ['Raccourcissez la référence.'] : []),
    ...(this.warehouseId() === null ? ['Choisissez l’entrepôt.'] : []),
    ...(this.search.busy() ? ['Une pièce se cherche encore.'] : []),
    ...(this.draft.lines().length === 0 ? ['Ajoutez au moins une pièce.'] : []),
    ...(this.draft.lines().length > RETURN_LINES_MAX
      ? [`${String(RETURN_LINES_MAX)} lignes au plus par retour.`]
      : []),
    ...(this.quarantineMissing()
      ? ['Cet entrepôt n’a pas de quarantaine pour les pièces abîmées : ouvrez-en une d’abord.']
      : []),
  ]);
  protected readonly recap = computed(
    () =>
      `${piecesLabel(this.draft.pieces())} pour la ligne « ${this.orderLineRef().trim()} ». Un retour enregistré ne se modifie plus.`,
  );

  constructor() {
    void this.load();
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected lineOf(line: ReturnedLine): ReturnedLine {
    return line;
  }

  /** Une pièce garde l'état choisi au moment de sa lecture, même s'il change pendant la recherche. */
  async put(code: string, quantity: number): Promise<void> {
    if (this.gesture.busy()) {
      this.draft.refuse(`Le retour s’enregistre : ${code} n’y est pas.`);
      return;
    }
    const verdict = this.verdict();
    const found = await this.search.find(code);
    if (found.kind === 'missed') {
      this.draft.refuse(found.message);
    } else {
      this.draft.put({ sku: found.sku, article: found.article, verdict, quantity });
    }
  }

  async add(): Promise<void> {
    const [code, quantity] = [this.code().trim(), this.quantity()];
    if (quantity !== null && this.canAdd()) {
      this.code.set('');
      this.quantity.set(1);
      await this.put(code, quantity);
    }
  }

  async record(): Promise<void> {
    const warehouseId = this.warehouseId();
    if (warehouseId === null || this.blockers().length > 0) {
      return;
    }
    const payload: RecordFolieShopCustomerReturnPayload = {
      orderLineRef: this.orderLineRef().trim(),
      warehouseId,
      binId: this.binId(),
      pieces: this.draft.lines().map(({ sku, verdict, quantity }) => ({ sku, verdict, quantity })),
    };
    await this.gesture.run(
      'Le retour n’a pas pu être enregistré. La liste est gardée.',
      async () => {
        const { id } = await sentOnce(this.intents, JSON.stringify(payload), (key) =>
          this.api.record(payload, key),
        );
        this.notify.success('Retour enregistré.');
        await this.router.navigate(['/folie-shop/stock/retours-clients', id]);
      },
    );
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      const locations = await this.locationsApi.list('active');
      const [only, other] = locations.filter(({ kind }) => kind === 'warehouse');
      this.locations.set(locations);
      if (only !== undefined && other === undefined) {
        this.warehouseId.set(only.id);
      }
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
