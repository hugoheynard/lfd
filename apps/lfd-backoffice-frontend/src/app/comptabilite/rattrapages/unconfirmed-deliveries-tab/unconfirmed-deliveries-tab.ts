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
import {
  ObservedCancellationDialog,
  type KeptOrderChoice,
  type ObservedCancellationDialogData,
} from '../observed-cancellation-dialog/observed-cancellation-dialog';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'order', label: 'Commande' },
  { key: 'company', label: 'Client' },
  { key: 'day', label: 'Jour demandé' },
  { key: 'mode', label: 'Mode' },
  { key: 'total', label: 'Total commandé HT', numeric: true },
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
  /** L'enseigne, ou la raison sociale quand il n'y en a pas — en gras. */
  readonly clientName: string;
  /** La raison sociale sous l'enseigne ; `null` quand elle est déjà le nom. */
  readonly legalName: string | null;
  /** Le total commandé HT. */
  readonly total: string;
  /** Une livraison qui a été sur une tournée : par l'arrêt de sa tournée. */
  readonly byStop: boolean;
  /** « Enregistrer le retrait », ou « Enregistrer la livraison » sans tournée. */
  readonly recordLabel: string;
  /** Un retrait partiel pas encore soldé, et le jour prévu du reste s'il y en a un. */
  readonly remainder: string | null;
}

/**
 * **Rattrapages › À constater** (doc `le-pointage-et-les-rattrapages.md`) :
 * les bons servis avant aujourd'hui dont personne n'a constaté le retrait —
 * ils ne sont dans aucune facture tant qu'on ne l'a pas fait. Une livraison
 * qui a été sur une tournée se rattrape par l'arrêt de sa tournée : sa ligne
 * mène à « Arrêts ouverts ». Une livraison jamais mise sur une tournée (aucune
 * tournée faite) s'enregistre depuis sa ligne, comme un retrait.
 *
 * C'est aussi là que vit une commande qui ne partira jamais (doublon, pas
 * livrée, client absent) : une clôture ne prend que des bons soldés ou remis.
 * « Constater l'annulation » s'y offre donc sur chaque ligne ; la commande
 * gardée d'un doublon se choisit parmi les autres lignes du même client.
 *
 * Les deux gestes demandent `b2b_accounting_adjustments:write` ; sans ce
 * droit, la liste se lit et les gestes sont masqués. La vue ne dit pas
 * qu'une proposition attend sur un bon : le geste s'y offre, et le refus du
 * serveur le dit dans le dialogue.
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
  styleUrl: './unconfirmed-deliveries-tab.scss',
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
      ...clientOf(order),
      total: euros(order.totalHtCents),
      byStop: order.fulfillmentMethod === 'delivery' && order.everOnRound,
      recordLabel:
        order.fulfillmentMethod === 'delivery'
          ? 'Enregistrer la livraison'
          : 'Enregistrer le retrait',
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
    this.notify.success(
      order.fulfillmentMethod === 'delivery'
        ? `Livraison de la commande ${order.orderNumber} enregistrée.`
        : `Retrait de la commande ${order.orderNumber} enregistré.`,
    );
    await this.load();
  }

  /**
   * « Constater l'annulation » : une proposition, que l'onglet relit au
   * succès. La ligne reste — rien n'est annulé avant la validation.
   */
  protected async cancel(order: UnconfirmedDeliveryView): Promise<void> {
    const done = await this.panels.open<ObservedCancellationDialogData, boolean>(
      ObservedCancellationDialog,
      {
        data: {
          orderId: order.orderId,
          orderNumber: order.orderNumber,
          payerName: clientOf(order).clientName,
          keptChoices: keptChoicesOf(order, this.orders()),
          keptScope: 'unconfirmed',
        },
      },
    ).closed;
    if (done !== true) {
      return;
    }
    this.notify.success('Proposée : une autre personne doit la valider.');
    await this.load();
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(row: UnconfirmedRow): UnconfirmedRow {
    return row;
  }
}

/**
 * Les autres lignes du même client, candidates à la commande gardée d'un
 * doublon : « CMD-2026-0043 — retrait le 27 nov. 2026 — 42,50 € HT ».
 */
function keptChoicesOf(
  order: UnconfirmedDeliveryView,
  list: readonly UnconfirmedDeliveryView[],
): readonly KeptOrderChoice[] {
  return list
    .filter((other) => other.companyId === order.companyId && other.orderId !== order.orderId)
    .map((other) => ({
      orderId: other.orderId,
      label: `${other.orderNumber} — ${MODE_LABELS[other.fulfillmentMethod].toLowerCase()} le ${day(other.serviceDay)} — ${euros(other.totalHtCents)} HT`,
    }));
}

/** L'enseigne en gras, et la raison sociale dessous quand elle en diffère. */
function clientOf(order: UnconfirmedDeliveryView): {
  readonly clientName: string;
  readonly legalName: string | null;
} {
  const trade = order.companyTradeName.trim();
  if (trade === '' || trade === order.companyName) {
    return { clientName: order.companyName, legalName: null };
  }
  return { clientName: trade, legalName: order.companyName };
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
