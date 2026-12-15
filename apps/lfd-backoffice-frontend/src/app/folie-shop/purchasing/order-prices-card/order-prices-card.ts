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
  FolieShopPricedLineView,
  FolieShopPurchaseOrderPricingView,
  FolieShopPurchaseOrderView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { PageGestures } from '../data/gestures';
import { minorUnitsField, minorUnitsLabel, minorUnitsOf } from '../data/minor-units';
import { PurchasingValueService } from '../data/purchasing-value.service';

/** Une ligne et son prix, prête à montrer. */
interface PriceRow extends FolieShopPricedLineView {
  readonly content: string;
  readonly unit: string;
  readonly total: string;
}

/**
 * **Les prix d'une commande** (`plan-stock.md`, § 4.3, § 4.6), dans la devise
 * du fournisseur. La page ne monte cette carte que sous
 * `folie_shop_stock_value:read` : sans ce droit, rien n'est appelé. Les totaux
 * viennent du serveur ; l'écran n'en calcule aucun.
 *
 * **1 appel** à l'ouverture, un de plus chaque fois que la commande est relue.
 */
@Component({
  selector: 'app-order-prices-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './order-prices-card.html',
  styleUrl: './order-prices-card.scss',
})
export class OrderPricesCard {
  private readonly api = inject(PurchasingValueService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly gestures = new PageGestures();

  readonly order = input.required<FolieShopPurchaseOrderView>();
  /** Un prix est posé : la commande est à relire. */
  readonly changed = output();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly pricing = signal<FolieShopPurchaseOrderPricingView | null>(null);
  /** Les saisies pas encore enregistrées, par ligne : relire la commande les garde. */
  private readonly typed = signal<ReadonlyMap<string, string>>(new Map());

  protected readonly rowKey = (row: PriceRow): string => row.lineId;
  protected readonly currency = computed(() => this.order().currencyCode);
  protected readonly editable = computed(
    () => this.order().status === 'draft' && this.permissions.can('folie_shop_stock_value:write'),
  );
  protected readonly rows = computed<readonly PriceRow[]>(() => {
    const contents = new Map(
      this.order().lines.map((line) => [line.id, line.items.map(({ sku }) => sku).join(', ')]),
    );
    return (this.pricing()?.lines ?? []).map((line) => ({
      ...line,
      content: contents.get(line.lineId) ?? '',
      unit: this.labelOf(line.unitPriceMinor),
      total: this.labelOf(line.totalMinor),
    }));
  });
  protected readonly total = computed(() => {
    const total = this.pricing()?.totalMinor ?? null;
    return total === null ? null : this.labelOf(total);
  });
  protected readonly columns = computed<readonly FoldTableColumn<PriceRow>[]>(() => [
    { key: 'position', label: 'Ligne', value: (row) => row.position },
    { key: 'content', label: 'Articles', value: (row) => row.content },
    { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
    { key: 'unit', label: `Prix d’une pièce (${this.currency()})` },
    { key: 'total', label: 'Total', numeric: true, value: (row) => row.total },
  ]);

  /** Les prix saisis qui diffèrent de ceux du serveur ; `null` si l'un d'eux est illisible. */
  private readonly changes = computed<readonly (readonly [string, number])[] | null>(() => {
    const pricing = this.pricing();
    const changes: (readonly [string, number])[] = [];
    for (const line of pricing?.lines ?? []) {
      const raw = this.typed().get(line.lineId);
      if (raw === undefined || pricing === null || raw === this.savedField(line)) {
        continue;
      }
      const minor = minorUnitsOf(raw, pricing.exponent);
      if (minor === null) {
        return null;
      }
      if (minor !== line.unitPriceMinor) {
        changes.push([line.lineId, minor]);
      }
    }
    return changes;
  });
  readonly canSave = computed(() => (this.changes()?.length ?? 0) > 0 && !this.gestures.busy());
  private reading = 0;

  constructor() {
    effect(() => {
      const { id } = this.order();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    await this.load(this.order().id);
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: PriceRow): PriceRow {
    return row;
  }

  protected fieldOf(line: FolieShopPricedLineView): string {
    return this.typed().get(line.lineId) ?? this.savedField(line);
  }

  type(lineId: string, raw: string): void {
    this.typed.update((typed) => new Map(typed).set(lineId, raw));
  }

  protected errorsOf(
    lineId: string,
  ): readonly { readonly kind: string; readonly message: string }[] {
    const raw = this.typed().get(lineId)?.trim() ?? '';
    const exponent = this.pricing()?.exponent ?? 0;
    if (raw === '' || minorUnitsOf(raw, exponent) !== null) {
      return [];
    }
    const message =
      exponent === 0
        ? 'Un nombre entier : cette devise n’a pas de centimes.'
        : `Un montant, avec ${String(exponent)} chiffres au plus après la virgule.`;
    return [{ kind: 'amount', message }];
  }

  /** Un prix après l'autre ; un refus arrête là, et la commande se relit avec ce qui est passé. */
  async save(): Promise<void> {
    const changes = this.changes();
    if (changes === null || !this.canSave()) {
      return;
    }
    const { id } = this.order();
    await this.gestures.run(
      changes.length > 1 ? 'Prix enregistrés.' : 'Prix enregistré.',
      'Le prix n’a pas pu être enregistré.',
      async () => {
        for (const [lineId, minor] of changes) {
          await this.api.setUnitPrice(id, lineId, minor);
          this.forget(lineId);
        }
      },
    );
    this.changed.emit();
  }

  private forget(lineId: string): void {
    this.typed.update((typed) => new Map([...typed].filter(([key]) => key !== lineId)));
  }

  private savedField(line: FolieShopPricedLineView): string {
    return line.unitPriceMinor === null
      ? ''
      : minorUnitsField(line.unitPriceMinor, this.pricing()?.exponent ?? 0);
  }

  private labelOf(minor: number | null): string {
    const pricing = this.pricing();
    return minor === null || pricing === null
      ? '—'
      : minorUnitsLabel(minor, pricing.exponent, pricing.currencyCode);
  }

  private async load(id: string): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    try {
      const pricing = await this.api.pricingOf(id);
      if (reading === this.reading) {
        this.pricing.set(pricing);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
