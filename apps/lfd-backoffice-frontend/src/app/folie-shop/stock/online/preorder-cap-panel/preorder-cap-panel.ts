import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  type OnInit,
  signal,
  untracked,
} from '@angular/core';
import type {
  FolieShopIncomingStockView,
  FolieShopPreorderQuotaView,
  FolieShopStockWithBinsView,
  FolieShopVariantWithoutStockView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldComboboxComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { PanelGesture } from '../../../purchasing/data/gestures';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { namedSku } from '../../data/article-name';
import { StockCatalogueService } from '../../data/stock-catalogue.service';
import { StockLevelsService } from '../../data/stock-levels.service';
import { isPieceCount, STOCK_PIECES_MAX } from '../../data/stock-pieces';
import { articleChoices } from '../../replenishment/data/rule-choices';
import { PreorderQuotasService } from '../data/preorder-quotas.service';
import { arrivalLine, boughtFor, promisedLabel } from '../data/preorder-words';

/** Un emplacement en ligne, et l'entrepôt où arrivent ses pièces. */
export interface OnlinePlace {
  readonly id: string;
  readonly name: string;
  readonly warehouse: { readonly id: string; readonly name: string };
}

export interface PreorderCapPanelData {
  readonly places: readonly OnlinePlace[];
  /** Les contingents ouverts : un article ne s'ouvre pas deux fois, et deux sites partagent l'arrivage. */
  readonly quotas: readonly FolieShopPreorderQuotaView[];
  /** Celui à changer ; `null` : en ouvrir un. */
  readonly quota: FolieShopPreorderQuotaView | null;
  /** Où chercher des articles à proposer. */
  readonly sourceIds: readonly string[];
}

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Ouvrir une précommande, en changer le nombre, ou la fermer**
 * (`plan-stock.md`, § 7.2), face à ce qui arrive à l'entrepôt. Baisser se peut
 * toujours, jusqu'à ce qui est déjà promis. Le serveur reste juge : l'à venir
 * change pendant la saisie. Se ferme sur `true`.
 *
 * Pour proposer des articles : **1 appel** par emplacement source, et 1 pour
 * ceux qui n'ont plus une pièce. Puis 1 par article choisi, pour ses arrivages.
 */
@Component({
  selector: 'app-preorder-cap-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldComboboxComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './preorder-cap-panel.html',
  styleUrl: './preorder-cap-panel.scss',
})
export class PreorderCapPanel implements OnInit {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(PreorderQuotasService);
  private readonly levels = inject(StockLevelsService);
  private readonly catalogue = inject(StockCatalogueService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<PreorderCapPanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly locationId = linkedSignal(() => {
    const { quota, places } = this.data();
    return quota?.locationId ?? (places.length === 1 ? (places[0]?.id ?? null) : null);
  });
  readonly sku = linkedSignal(() => this.data().quota?.sku ?? null);
  readonly cap = linkedSignal(() => this.data().quota?.cap ?? null);

  protected readonly max = STOCK_PIECES_MAX;
  protected readonly choicesState = signal<LoadState>('loading');
  protected readonly arrivalsState = signal<LoadState>('loading');
  private readonly stock = signal<readonly FolieShopStockWithBinsView[]>([]);
  private readonly without = signal<readonly FolieShopVariantWithoutStockView[]>([]);
  private readonly incoming = signal<readonly FolieShopIncomingStockView[]>([]);

  protected readonly corrected = computed(() => {
    const { quota } = this.data();
    return quota === null ? null : namedSku(quota.sku, quota.article);
  });
  protected readonly placeOptions = computed(() =>
    this.data().places.map(({ id, name }) => ({ value: id, label: name })),
  );
  /** Un emplacement archivé depuis n'est plus dans la liste : le contingent le nomme encore. */
  protected readonly place = computed<OnlinePlace | null>(() => {
    const { places, quota } = this.data();
    return quota === null
      ? (places.find(({ id }) => id === this.locationId()) ?? null)
      : { id: quota.locationId, name: quota.locationName, warehouse: quota.warehouse };
  });
  protected readonly articles = computed(() => {
    const open = new Set(
      this.data()
        .quotas.filter(({ locationId }) => locationId === this.locationId())
        .map(({ sku }) => sku),
    );
    return articleChoices(this.stock(), this.without()).filter(({ value }) => !open.has(value));
  });

  private readonly coming = computed(() =>
    boughtFor(this.incoming(), this.place()?.warehouse.id ?? ''),
  );
  protected readonly arrivals = computed(() => this.coming().map(arrivalLine));
  /** Ce qu'un autre site vend déjà d'avance sur le même arrivage. */
  private readonly elsewhere = computed(() =>
    this.data()
      .quotas.filter(
        ({ sku, warehouse, locationId }) =>
          sku === this.sku() &&
          warehouse.id === this.place()?.warehouse.id &&
          locationId !== this.locationId(),
      )
      .reduce((sum, { cap }) => sum + cap, 0),
  );
  /** Le plus qui peut s'ouvrir ; `null` : ce qui arrive n'est pas lu. */
  private readonly roof = computed(() =>
    this.arrivalsState() === 'ready'
      ? Math.max(this.coming().reduce((sum, { pieces }) => sum + pieces, 0) - this.elsewhere(), 0)
      : null,
  );
  private readonly promised = computed(() => this.data().quota?.reserved ?? 0);
  protected readonly capHint = computed(() => {
    const [roof, promised, elsewhere] = [this.roof(), this.promised(), this.elsewhere()];
    return [
      roof === null ? '' : `${piecesLabel(roof)} au plus.`,
      elsewhere === 0 ? '' : `Un autre site en vend déjà ${String(elsewhere)} d’avance.`,
      promised === 0 ? '' : `Ce nombre comprend ${promisedLabel(promised)}.`,
    ]
      .filter((part) => part !== '')
      .join(' ');
  });
  protected readonly capErrors = computed(() => {
    const message = this.capProblem();
    return message === null ? [] : [{ kind: 'cap', message }];
  });
  readonly canSubmit = computed(() => {
    const cap = this.cap();
    return (
      this.place() !== null &&
      this.sku() !== null &&
      isPieceCount(cap) &&
      cap > 0 &&
      cap !== this.data().quota?.cap &&
      this.capProblem() === null &&
      !this.gesture.busy()
    );
  });
  /** Il reste quelque chose à vendre d'avance, donc quelque chose à fermer. */
  protected readonly canClose = computed(() => {
    const { quota } = this.data();
    return quota !== null && quota.cap > quota.reserved;
  });
  protected readonly closeMessage = computed(() =>
    this.promised() === 0
      ? 'Le site ne vendra plus cet article avant son arrivée.'
      : `Le site n’en vendra plus d’avance. On servira à l’arrivée ${promisedLabel(this.promised())}.`,
  );
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    effect(() => {
      const sku = this.sku();
      if (sku !== null) {
        untracked(() => void this.loadArrivals(sku));
      }
    });
  }

  ngOnInit(): void {
    if (this.data().quota === null) {
      void this.loadChoices();
    }
  }

  /** Un article libre sur un site peut être déjà ouvert sur l'autre. */
  choosePlace(id: string): void {
    this.locationId.set(id);
    this.sku.set(null);
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const [place, sku, cap] = [this.place(), this.sku(), this.cap()];
    if (place === null || sku === null || cap === null || !this.canSubmit()) {
      return;
    }
    await this.gesture.run('La précommande n’a pas pu être enregistrée.', async () => {
      await this.api.setCap(place.id, sku, cap);
      this.ref.close(true);
    });
  }

  async close(): Promise<void> {
    const { quota } = this.data();
    if (quota !== null) {
      await this.gesture.run('La précommande n’a pas pu être fermée.', async () => {
        await this.api.close(quota.locationId, quota.sku);
        this.ref.close(true);
      });
    }
  }

  async loadChoices(): Promise<void> {
    this.choicesState.set('loading');
    try {
      const [without, ...stock] = await Promise.all([
        this.catalogue.withoutStock(),
        ...this.data().sourceIds.map((id) => this.levels.at(id)),
      ]);
      this.without.set(without);
      this.stock.set(stock.flat());
      this.choicesState.set('ready');
    } catch {
      this.choicesState.set('error');
    }
  }

  /** Ce qui cloche dans le nombre ; `null` : rien, ou rien de saisi. */
  private capProblem(): string | null {
    const [cap, roof, promised] = [this.cap(), this.roof(), this.promised()];
    if (cap === null) {
      return null;
    }
    if (cap < promised) {
      return `Pas moins : ${promisedLabel(promised)} à des clients.`;
    }
    const raised = cap > (this.data().quota?.cap ?? 0);
    return raised && roof !== null && cap > roof
      ? `Trop : on ne vend pas d’avance plus que ce qui arrive (${piecesLabel(roof)}).`
      : null;
  }

  private async loadArrivals(sku: string): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.arrivalsState.set('loading');
    try {
      const { incoming } = await this.levels.item(sku);
      if (reading === this.reading) {
        this.incoming.set(incoming);
        this.arrivalsState.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.arrivalsState.set('error');
      }
    }
  }
}
