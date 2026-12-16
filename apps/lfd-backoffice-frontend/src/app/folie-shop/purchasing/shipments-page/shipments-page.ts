import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type { FolieShopShipmentSummaryView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  FoldPanelHostService,
  type FoldTabItem,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { expectedDayLabel } from '../../stock/data/incoming-stock';
import {
  PurchasingReferencesService,
  warehouseName,
  type WarehousesRead,
} from '../data/purchasing-references.service';
import { lateFirst, SHIPMENT_STATUS_LABELS, type ShipmentFilter } from '../data/shipment-words';
import { ShipmentsService } from '../data/shipments.service';
import { PlanShipmentPanel } from '../plan-shipment-panel/plan-shipment-panel';
import { PurchasingTabs } from '../purchasing-tabs/purchasing-tabs';

type LoadState = 'loading' | 'error' | 'ready';
type ShipmentTab = Extract<ShipmentFilter, 'open' | 'received' | 'cancelled' | 'lost'>;

const TABS: readonly FoldTabItem<ShipmentTab>[] = [
  { key: 'open', label: 'En cours' },
  { key: 'received', label: 'Réceptionnés' },
  { key: 'cancelled', label: 'Annulés' },
  { key: 'lost', label: 'Perdus' },
];

const EMPTY: Readonly<Record<ShipmentTab, { readonly title: string; readonly subtitle: string }>> =
  {
    open: {
      title: 'Aucun conteneur en cours',
      subtitle: 'Créez-en un quand un fournisseur annonce un envoi.',
    },
    received: {
      title: 'Aucun conteneur réceptionné',
      subtitle: 'Un conteneur paraît ici quand sa réception est validée au stock.',
    },
    cancelled: { title: 'Aucun conteneur annulé', subtitle: 'Seul un conteneur prévu s’annule.' },
    lost: {
      title: 'Aucun conteneur perdu',
      subtitle: 'Seul un conteneur en route se déclare perdu.',
    },
  };

/**
 * **Les conteneurs** (`documentation/folie-shop/plan-stock.md`, § 4.4), les
 * retards en tête. Le retard vient du serveur, qui le lit à son horloge.
 *
 * À l'ouverture : **2 appels** (les conteneurs en cours, le nom des
 * entrepôts). Un de plus par changement d'onglet.
 */
@Component({
  selector: 'app-shipments-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    PurchasingTabs,
  ],
  templateUrl: './shipments-page.html',
  styleUrl: './shipments-page.scss',
})
export class ShipmentsPage {
  private readonly api = inject(ShipmentsService);
  private readonly references = inject(PurchasingReferencesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly tabs = TABS;
  protected readonly rowKey = (row: FolieShopShipmentSummaryView): string => row.id;

  readonly tab = signal<ShipmentTab>('open');
  protected readonly state = signal<LoadState>('loading');
  protected readonly rows = signal<readonly FolieShopShipmentSummaryView[]>([]);
  private readonly warehouses = signal<WarehousesRead | null>(null);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));
  protected readonly emptyTitle = computed(() => EMPTY[this.tab()].title);
  protected readonly emptySubtitle = computed(() => EMPTY[this.tab()].subtitle);
  /** Sans les noms des entrepôts, pas de colonne vide à leur place. */
  protected readonly columns = computed<readonly FoldTableColumn<FolieShopShipmentSummaryView>[]>(
    () => {
      const warehouses = this.warehouses();
      const destination: readonly FoldTableColumn<FolieShopShipmentSummaryView>[] =
        warehouses?.state === 'ready'
          ? [
              {
                key: 'destination',
                label: 'Vers',
                value: (row) => warehouseName(warehouses, row.destinationLocationId),
              },
            ]
          : [];
      return [
        { key: 'reference', label: 'Référence', value: (row) => row.reference },
        { key: 'status', label: 'État' },
        { key: 'arrival', label: 'Arrivée', value: arrivalLabel },
        ...destination,
        { key: 'carrier', label: 'Transporteur', value: (row) => row.carrier ?? '—' },
        { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
      ];
    },
  );
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.references.warehouses().then((read) => {
      this.warehouses.set(read);
    });
    effect(() => {
      const status = this.tab();
      untracked(() => void this.load(status));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.tab());
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected statusOf(row: FolieShopShipmentSummaryView): string {
    return SHIPMENT_STATUS_LABELS[row.status];
  }

  protected isLate(row: FolieShopShipmentSummaryView): boolean {
    return row.late;
  }

  protected async plan(): Promise<void> {
    const id = await this.panels.open<string>(PlanShipmentPanel).closed;
    if (id !== undefined) {
      this.open(id);
    }
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/achats/conteneurs', id]);
  }

  private async load(status: ShipmentTab): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.state.set('loading');
    try {
      const rows = await this.api.list(status);
      if (reading === this.reading) {
        this.rows.set(lateFirst(rows));
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}

/** Le jour constaté s'il l'est, sinon le jour prévu. */
function arrivalLabel({ arrivedOn, expectedArrivalOn }: FolieShopShipmentSummaryView): string {
  if (arrivedOn !== null) {
    return `Arrivé le ${expectedDayLabel(arrivedOn)}`;
  }
  return expectedArrivalOn === null
    ? 'Date inconnue'
    : `Prévue le ${expectedDayLabel(expectedArrivalOn)}`;
}
