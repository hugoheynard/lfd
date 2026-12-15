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
  FolieShopLandedCostAllocation,
  FolieShopLandedCostKind,
  FolieShopLandedCostsView,
  FolieShopLandedCostView,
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
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  type FoldSelectOption,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { GestureIntents, sentOnce } from '../../../shared/gesture-intents';
import { PageGestures } from '../data/gestures';
import { minorUnitsOf } from '../data/minor-units';
import { PurchasingValueService } from '../data/purchasing-value.service';
import { isNotReceived } from '../data/shipment-words';

const KIND_LABELS: Readonly<Record<FolieShopLandedCostKind, string>> = {
  freight: 'Transport',
  customs_duty: 'Droits de douane',
  forwarding: 'Transitaire',
  insurance: 'Assurance',
  other: 'Autre',
};

const ALLOCATION_LABELS: Readonly<Record<FolieShopLandedCostAllocation, string>> = {
  value: 'Selon la valeur',
  pieces: 'Selon le nombre de pièces',
};

const ALLOCATION_HINTS: Readonly<Record<FolieShopLandedCostAllocation, string>> = {
  value: 'Un article cher en porte plus : la douane, l’assurance.',
  pieces: 'Chaque pièce en porte autant : un forfait de manutention.',
};

/** L'euro a deux décimales : le montant part en centimes. */
const EURO_EXPONENT = 2;

const COLUMNS: readonly FoldTableColumn<FolieShopLandedCostView>[] = [
  {
    key: 'kind',
    label: 'Nature',
    value: (row) => KIND_LABELS[row.kind] + (row.late ? ', connu après la réception' : ''),
  },
  { key: 'allocation', label: 'Réparti', value: (row) => ALLOCATION_LABELS[row.allocation] },
  { key: 'invoice', label: 'Facture', value: (row) => row.invoiceReference ?? '—' },
  {
    key: 'amount',
    label: 'Montant',
    numeric: true,
    value: (row) => formatCents(row.amountCents),
  },
];

/**
 * **Les frais d'approche d'un conteneur** (`plan-stock.md`, § 4.5), en
 * centimes d'euro. La page ne monte cette carte que sous
 * `folie_shop_stock_value:read`. **1 appel** à l'ouverture.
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
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './shipment-costs-card.html',
  styleUrl: './shipment-costs-card.scss',
})
export class ShipmentCostsCard {
  private readonly api = inject(PurchasingValueService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();
  protected readonly gestures = new PageGestures();

  readonly shipment = input.required<FolieShopShipmentView>();

  protected readonly kinds = optionsOf(KIND_LABELS);
  protected readonly allocations = optionsOf(ALLOCATION_LABELS);
  protected readonly rowKey = (row: FolieShopLandedCostView): string => row.id;
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly view = signal<FolieShopLandedCostsView | null>(null);

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly kind = signal<FolieShopLandedCostKind>('freight');
  readonly allocation = signal<FolieShopLandedCostAllocation>('value');
  readonly amount = signal('');
  readonly invoiceReference = signal('');

  protected readonly costs = computed(() => this.view()?.costs ?? []);
  protected readonly total = computed(() => formatCents(this.view()?.totalCents ?? 0));
  protected readonly editable = computed(
    () =>
      this.permissions.can('folie_shop_stock_value:write') && isNotReceived(this.shipment().status),
  );
  protected readonly columns = computed(() =>
    this.editable() ? [...COLUMNS, { key: 'actions', label: 'Actions' }] : COLUMNS,
  );
  protected readonly allocationHint = computed(() => ALLOCATION_HINTS[this.allocation()]);
  private readonly amountCents = computed(() => minorUnitsOf(this.amount(), EURO_EXPONENT));
  protected readonly amountErrors = computed(() =>
    this.amount().trim() === '' || this.amountCents() !== null
      ? []
      : [
          {
            kind: 'amount',
            message: 'Un montant en euros, avec deux chiffres au plus après la virgule.',
          },
        ],
  );
  readonly canAdd = computed(() => (this.amountCents() ?? 0) > 0 && !this.gestures.busy());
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
    return KIND_LABELS[cost.kind];
  }

  async add(): Promise<void> {
    const amountCents = this.amountCents();
    if (amountCents === null || !this.canAdd()) {
      return;
    }
    const payload = {
      kind: this.kind(),
      amountCents,
      invoiceReference: this.invoiceReference().trim() || null,
      allocation: this.allocation(),
    };
    const done = await this.gestures.run('Frais ajouté.', 'Le frais n’a pas pu être ajouté.', () =>
      sentOnce(this.intents, this.shipmentId(), (key) =>
        this.api.addCost(this.shipmentId(), payload, key),
      ),
    );
    if (done) {
      this.amount.set('');
      this.invoiceReference.set('');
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

  private async load(id: string): Promise<void> {
    try {
      this.view.set(await this.api.costsOf(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}

function optionsOf<K extends string>(
  labels: Readonly<Record<K, string>>,
): readonly FoldSelectOption<K>[] {
  return (Object.keys(labels) as K[]).map((value) => ({ value, label: labels[value] }));
}
