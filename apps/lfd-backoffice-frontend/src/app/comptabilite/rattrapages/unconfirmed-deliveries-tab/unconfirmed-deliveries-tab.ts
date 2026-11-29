import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { UnconfirmedDeliveryView } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLinkComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { day, euros } from '../../invoice-dossier-format';
import {
  HandoverAdjustmentDialog,
  type HandoverAdjustmentDialogData,
} from '../handover-adjustment-dialog/handover-adjustment-dialog';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'order', label: 'Commande' },
  { key: 'company', label: 'Client' },
  { key: 'day', label: 'Jour demandé' },
  { key: 'mode', label: 'Mode' },
  { key: 'total', label: 'Total commandé', numeric: true },
  { key: 'actions', label: 'Actions' },
];

const MODE_LABELS: Readonly<Record<UnconfirmedDeliveryView['fulfillmentMethod'], string>> = {
  pickup: 'Retrait',
  delivery: 'Livraison',
};

/** Une ligne telle que la table l'écrit : le gabarit n'indexe rien. */
interface UnconfirmedRow {
  readonly order: UnconfirmedDeliveryView;
  readonly orderId: string;
  readonly day: string;
  readonly mode: string;
  readonly total: string;
  /** Un retrait partiel pas encore soldé, et le jour prévu du reste s'il y en a un. */
  readonly remainder: string | null;
}

/**
 * **Rattrapages › À constater** (plan `plan-pointage-avant-facture.md`,
 * § 19, P3) : les bons servis avant aujourd'hui dont personne n'a constaté
 * le retrait — ils ne sont dans aucune facture tant qu'on ne l'a pas fait.
 * « Enregistrer le retrait » demande `b2b_accounting_adjustments:write` ;
 * sans ce droit, la liste se lit et le geste est masqué. Une livraison se
 * rattrape par l'arrêt de sa tournée : sa ligne mène à « Arrêts ouverts ».
 */
@Component({
  selector: 'app-unconfirmed-deliveries-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLinkComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './unconfirmed-deliveries-tab.html',
})
export class UnconfirmedDeliveriesTab {
  private readonly api = inject(AccountingAdjustmentsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  /** « Par l'arrêt de sa tournée » : la page ouvre l'onglet « Arrêts ouverts ». */
  readonly openStops = output();

  protected readonly orders = signal<readonly UnconfirmedDeliveryView[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);

  protected readonly canWrite = computed(() =>
    this.permissions.can('b2b_accounting_adjustments:write'),
  );
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: UnconfirmedRow): string => row.orderId;
  protected readonly rows = computed<readonly UnconfirmedRow[]>(() =>
    this.orders().map((order) => ({
      order,
      orderId: order.orderId,
      day: day(order.serviceDay),
      mode: MODE_LABELS[order.fulfillmentMethod],
      total: euros(order.totalCents),
      remainder: remainderOf(order),
    })),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.orders.set((await this.api.unconfirmedDeliveries()).orders);
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Les bons à constater sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected async record(order: UnconfirmedDeliveryView): Promise<void> {
    const done = await this.panels.open<HandoverAdjustmentDialogData, boolean>(
      HandoverAdjustmentDialog,
      { data: { order } },
    ).closed;
    if (done !== true) {
      return;
    }
    // La ligne sort tout de suite ; la relecture confirme ce que le serveur sait.
    this.orders.update((list) => list.filter((row) => row.orderId !== order.orderId));
    this.notify.success(`Retrait de la commande ${order.orderNumber} enregistré.`);
    await this.load();
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(row: UnconfirmedRow): UnconfirmedRow {
    return row;
  }
}

/** « retirée en partie, reste prévu le 3 déc. 2026 » — rien quand rien n'a été retiré. */
function remainderOf(order: UnconfirmedDeliveryView): string | null {
  if (!order.awaitingRemainder) {
    return null;
  }
  return order.remainderPlannedOn === null
    ? 'retirée en partie'
    : `retirée en partie, reste prévu le ${day(order.remainderPlannedOn)}`;
}
