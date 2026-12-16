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
import type {
  AddFolieShopLandedCostPayload,
  FolieShopLandedCostsView,
  FolieShopLandedCostView,
  FolieShopReversedLandedCostView,
  FolieShopShipmentView,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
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
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { GestureIntents, sentOnce } from '../../../shared/gesture-intents';
import { PageGestures } from '../data/gestures';
import { COST_ALLOCATION_LABELS, COST_KIND_LABELS } from '../data/landed-cost-words';
import { PurchasingValueService } from '../data/purchasing-value.service';
import { isNotReceived } from '../data/shipment-words';
import { LandedCostForm } from '../landed-cost-form/landed-cost-form';
import { ReasonPanel, type ReasonPanelData } from '../reason-panel/reason-panel';

const COLUMNS: readonly FoldTableColumn<FolieShopLandedCostView>[] = [
  {
    key: 'kind',
    label: 'Nature',
    value: (row) => COST_KIND_LABELS[row.kind] + (row.late ? ', connu après la réception' : ''),
  },
  { key: 'allocation', label: 'Réparti', value: (row) => COST_ALLOCATION_LABELS[row.allocation] },
  { key: 'invoice', label: 'Facture', value: (row) => row.invoiceReference ?? '—' },
  {
    key: 'amount',
    label: 'Montant',
    numeric: true,
    value: (row) => formatCents(row.amountCents),
  },
];

const ON_DAY = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' });

const REVERSED_COLUMNS: readonly FoldTableColumn<FolieShopReversedLandedCostView>[] = [
  { key: 'kind', label: 'Nature', value: (row) => COST_KIND_LABELS[row.kind] },
  { key: 'invoice', label: 'Facture', value: (row) => row.invoiceReference ?? '—' },
  {
    key: 'amount',
    label: 'Montant',
    numeric: true,
    value: (row) => formatCents(row.amountCents),
  },
  { key: 'on', label: 'Annulé le', value: (row) => ON_DAY.format(new Date(row.reversal.at)) },
  { key: 'reason', label: 'Motif', value: (row) => row.reversal.reason },
];

/**
 * **Les frais d'approche d'un conteneur** (`plan-stock.md`, § 4.5), en
 * centimes d'euro. Avant la réception, un frais s'ajoute et se retire ; après,
 * il revalorise le stock aussitôt, et s'annule avec un motif. La page ne monte
 * cette carte que sous `folie_shop_stock_value:read`. **1 appel** à l'ouverture.
 */
@Component({
  selector: 'app-shipment-costs-card',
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
    LandedCostForm,
  ],
  templateUrl: './shipment-costs-card.html',
  styleUrl: './shipment-costs-card.scss',
})
export class ShipmentCostsCard {
  private readonly api = inject(PurchasingValueService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();
  protected readonly gestures = new PageGestures();

  readonly shipment = input.required<FolieShopShipmentView>();

  protected readonly reversedColumns = REVERSED_COLUMNS;
  protected readonly rowKey = (row: FolieShopLandedCostView): string => row.id;
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly view = signal<FolieShopLandedCostsView | null>(null);

  protected readonly costs = computed(() => this.view()?.costs ?? []);
  protected readonly reversed = computed(() => this.view()?.reversed ?? []);
  protected readonly total = computed(() => formatCents(this.view()?.totalCents ?? 0));
  private readonly canWrite = computed(() => this.permissions.can('folie_shop_stock_value:write'));
  protected readonly late = computed(() => this.shipment().status === 'received');
  protected readonly editable = computed(
    () => this.canWrite() && (this.late() || isNotReceived(this.shipment().status)),
  );
  protected readonly columns = computed(() =>
    this.editable() && this.costs().some((cost) => this.canUndo(cost))
      ? [...COLUMNS, { key: 'actions', label: 'Actions' }]
      : COLUMNS,
  );
  private readonly shipmentId = computed(() => this.shipment().id);

  constructor() {
    effect(() => {
      const id = this.shipmentId();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.shipmentId());
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected costOf(row: FolieShopLandedCostView): FolieShopLandedCostView {
    return row;
  }

  protected kindOf(cost: FolieShopLandedCostView): string {
    return COST_KIND_LABELS[cost.kind];
  }

  /** Réparti par la réception, un frais saisi avant elle ne bouge plus. */
  protected canUndo(cost: FolieShopLandedCostView): boolean {
    return !this.late() || cost.late;
  }

  async add(payload: AddFolieShopLandedCostPayload, form: { clear(): void }): Promise<void> {
    const id = this.shipmentId();
    const late = this.late();
    const done = await this.gestures.run(
      late ? 'Frais ajouté : la valeur du stock est corrigée.' : 'Frais ajouté.',
      'Le frais n’a pas pu être ajouté.',
      () =>
        sentOnce(this.intents, `${id}/${late ? 'late' : 'before'}`, (key) =>
          late ? this.api.addLateCost(id, payload, key) : this.api.addCost(id, payload, key),
        ),
    );
    if (done) {
      form.clear();
      await this.reload();
    }
  }

  async withdraw(cost: FolieShopLandedCostView): Promise<void> {
    const done = await this.gestures.run('Frais retiré.', 'Le frais n’a pas pu être retiré.', () =>
      this.api.withdrawCost(this.shipmentId(), cost.id),
    );
    if (done) {
      await this.reload();
    }
  }

  async reverse(cost: FolieShopLandedCostView): Promise<void> {
    const done = await this.panels.open<ReasonPanelData, true>(ReasonPanel, {
      data: {
        title: 'Annuler le frais',
        subtitle: `${this.kindOf(cost)}, ${formatCents(cost.amountCents)}`,
        explanation:
          'La valeur du stock est corrigée dans l’autre sens. Le frais reste écrit à part, avec votre motif, et ne compte plus. C’est définitif : s’il le fallait, ressaisissez-le.',
        label: 'Pourquoi il s’annule',
        action: 'Annuler le frais',
        fallback: 'Le frais n’a pas pu être annulé.',
        send: (reason) => this.api.reverseLateCost(this.shipmentId(), cost.id, reason),
      },
    }).closed;
    if (done === true) {
      await this.reload();
    }
  }

  private async load(id: string): Promise<void> {
    try {
      this.view.set(await this.api.costsOf(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
