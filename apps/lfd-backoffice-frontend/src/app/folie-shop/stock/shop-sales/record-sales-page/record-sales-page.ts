import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type {
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
  RecordFolieShopShopSalesPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { parisToday } from '../../../../shared/paris-today';
import { PanelGesture } from '../../../purchasing/data/gestures';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { skuFrom } from '../../data/article-name';
import { CodeSearch } from '../../data/code-search';
import { expectedDayLabel } from '../../data/incoming-stock';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { isPieceCount, STOCK_PIECES_MAX } from '../../data/stock-pieces';
import { ScanField } from '../../scan/scan-field/scan-field';
import { SalesDraft } from '../data/sales-draft';
import { ShopSalesService } from '../data/shop-sales.service';
import { PasteSalesCard } from '../paste-sales-card/paste-sales-card';
import { SalesLinesCard } from '../sales-lines-card/sales-lines-card';

/**
 * **Saisir les ventes d'un jour** d'une boutique
 * (`documentation/folie-shop/plan-stock.md`, § 8) : au scan, à la main, ou
 * collées depuis un tableur. Une seconde saisie du même jour se dit complément.
 *
 * **1 appel** à l'ouverture (les emplacements), 2 par boutique choisie : son
 * stock, et ses jours déjà saisis.
 */
@Component({
  selector: 'app-record-sales-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPageLayoutComponent,
    PasteSalesCard,
    RouterLink,
    SalesLinesCard,
    ScanField,
  ],
  templateUrl: './record-sales-page.html',
  styleUrl: './record-sales-page.scss',
})
export class RecordSalesPage {
  private readonly api = inject(ShopSalesService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly levels = inject(StockLevelsService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();
  private readonly search = new CodeSearch();
  private readonly paste = viewChild(PasteSalesCard);

  protected readonly today = parisToday();
  protected readonly max = STOCK_PIECES_MAX;
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly shops = signal<readonly FolieShopStockLocationView[]>([]);
  protected readonly shopOptions = computed(() =>
    this.shops().map(({ id, name }) => ({ value: id, label: name })),
  );
  /** `null` : pas chargé, ou illisible. La saisie reste possible sans lui. */
  private readonly stock = signal<readonly FolieShopStockWithBinsView[] | null>(null);
  /** Les jours déjà saisis de cette boutique ; `null` : on ne sait pas. */
  private readonly recordedDays = signal<ReadonlySet<string> | null>(null);
  protected readonly shopReadFailed = signal(false);

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly shopId = signal<string | null>(null);
  readonly soldOn = signal('');
  readonly supplement = signal(false);
  readonly sku = signal('');
  readonly quantity = signal<number | null>(1);
  readonly draft = new SalesDraft(this.stock);

  private readonly shop = computed(
    () => this.shops().find(({ id }) => id === this.shopId()) ?? null,
  );
  protected readonly dayLabel = computed(() =>
    this.soldOn() === '' ? '' : expectedDayLabel(this.soldOn()),
  );
  protected readonly alreadyRecorded = computed(
    () => this.recordedDays()?.has(this.soldOn()) === true,
  );
  /** Le choix se montre quand ce jour est saisi, ou quand on n'a pas pu le savoir. */
  protected readonly offersSupplement = computed(
    () => this.soldOn() !== '' && (this.alreadyRecorded() || this.shopReadFailed()),
  );
  private readonly reference = computed(() => skuFrom(this.sku()));
  protected readonly skuErrors = computed(() =>
    this.sku().trim() === '' || this.reference() !== null
      ? []
      : [
          {
            kind: 'sku',
            message: 'La référence commence par FS- : elle est sur la fiche produit.',
          },
        ],
  );
  protected readonly canAdd = computed(() => {
    const quantity = this.quantity();
    return (
      this.reference() !== null && isPieceCount(quantity) && quantity > 0 && !this.gesture.busy()
    );
  });
  /** Ce qui manque pour enregistrer, dans les mots de l'écran. */
  readonly blockers = computed<readonly string[]>(() => {
    const list = this.draft.blocker();
    return [
      ...(this.shop() === null ? ['Choisissez la boutique.'] : []),
      ...(this.soldOn() === '' ? ['Choisissez le jour des ventes.'] : []),
      ...(this.soldOn() > this.today ? ['Ce jour n’est pas encore arrivé.'] : []),
      ...(this.alreadyRecorded() && !this.supplement()
        ? ['Ce jour est déjà saisi : cochez « C’est un complément », ou changez de jour.']
        : []),
      ...(this.search.busy() ? ['Un code-barres se cherche encore.'] : []),
      ...(list === null ? [] : [list]),
      ...(this.paste()?.pending() === true
        ? [
            'Le champ « Ventes du jour » contient encore du texte : ajoutez ses lignes, ou videz-le.',
          ]
        : []),
    ];
  });
  protected readonly recap = computed(() => {
    const beyond = this.draft.beyond();
    return [
      `${this.shop()?.name ?? ''}, ${this.dayLabel()} : ${piecesLabel(this.draft.pieces())} sortent du stock.`,
      ...(beyond === 0 ? [] : [`Dont ${piecesLabel(beyond)} en écart.`]),
      'Une saisie enregistrée ne se modifie plus.',
    ].join(' ');
  });
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.load();
    effect(() => {
      const shopId = this.shopId();
      if (shopId !== null) {
        untracked(() => void this.loadShop(shopId));
      }
    });
    effect(() => {
      // « Complément » se dit d'un jour et d'une boutique : il ne suit pas un autre choix.
      this.shopId();
      this.soldOn();
      untracked(() => this.supplement.set(false));
    });
  }

  async scan(code: string): Promise<void> {
    if (this.gesture.busy()) {
      this.draft.refuse(`Les ventes s’enregistrent : ${code} n’y est pas.`);
      return;
    }
    if (this.draft.scan(code)) {
      return;
    }
    const found = await this.search.find(code);
    if (found.kind === 'missed') {
      this.draft.refuse(found.message);
    } else {
      this.draft.add([{ sku: found.sku, quantity: 1 }]);
    }
  }

  add(): void {
    const [sku, quantity] = [this.reference(), this.quantity()];
    if (sku !== null && quantity !== null && this.canAdd()) {
      this.draft.add([{ sku, quantity }]);
      this.sku.set('');
      this.quantity.set(1);
    }
  }

  async record(): Promise<void> {
    const shop = this.shop();
    if (shop === null || this.blockers().length > 0) {
      return;
    }
    const payload: RecordFolieShopShopSalesPayload = {
      locationId: shop.id,
      soldOn: this.soldOn(),
      supplement: this.supplement(),
      lines: this.draft.lines(),
    };
    await this.gesture.run(
      'Les ventes n’ont pas pu être enregistrées. La liste est gardée.',
      async () => {
        const { id } = await sentOnce(this.intents, JSON.stringify(payload), (key) =>
          this.api.record(payload, key),
        );
        this.notify.success('Ventes enregistrées.');
        await this.router.navigate(['/folie-shop/stock/ventes', id]);
      },
    );
    if (this.gesture.refusal() !== null) {
      // Quelqu'un a pu saisir ce jour entre-temps : le choix du complément paraît alors.
      await this.loadShop(shop.id);
    }
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      const shops = (await this.locationsApi.list('active')).filter(({ kind }) => kind === 'shop');
      const [only, other] = shops;
      this.shops.set(shops);
      if (only !== undefined && other === undefined) {
        this.shopId.set(only.id);
      }
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async loadShop(shopId: string): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.shopReadFailed.set(false);
    this.stock.set(null);
    this.recordedDays.set(null);
    const [stock, sales] = await Promise.allSettled([
      this.levels.at(shopId),
      this.api.list(shopId),
    ]);
    if (reading !== this.reading) {
      return;
    }
    this.stock.set(stock.status === 'fulfilled' ? stock.value : null);
    this.recordedDays.set(
      sales.status === 'fulfilled' ? new Set(sales.value.map(({ soldOn }) => soldOn)) : null,
    );
    this.shopReadFailed.set(stock.status === 'rejected' || sales.status === 'rejected');
  }
}
