import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { UnconfirmedDeliveryView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLinkComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
  type FoldTableColumn,
  type FoldTableSort,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { day, euros } from '../../../comptabilite/invoice-dossier-format';
import {
  HandoverAdjustmentDialog,
  type HandoverAdjustmentDialogData,
} from '../handover-adjustment-dialog/handover-adjustment-dialog';
import {
  ObservedCancellationDialog,
  type KeptOrderChoice,
  type ObservedCancellationDialogData,
} from '../observed-cancellation-dialog/observed-cancellation-dialog';
import { matchesClient } from '../../../comptabilite/rattrapages/client-search';
import { openOrderSheet } from '../order-sheet-panel/open-order-sheet';

/**
 * Dans l'ordre de la liste des commandes — Pour le, Mode, Client, Commande,
 * Total — puis les gestes (décidé par Hugo le 2026-12-06) : en passant d'un
 * onglet à l'autre, l'œil retrouve chaque colonne à sa place.
 */
const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'day', label: 'Pour le', sortable: true },
  { key: 'mode', label: 'Mode' },
  { key: 'company', label: 'Client', sortable: true },
  { key: 'order', label: 'Commande' },
  { key: 'total', label: 'Total HT', numeric: true },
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
  /** La raison sociale, sous l'enseigne. */
  readonly legalName: string;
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
 * **Commandes › À constater** (doc `le-pointage-et-les-rattrapages.md`,
 * `plan-rattrapages-dans-commandes.md`, lot R3) : les bons servis jusqu'à
 * aujourd'hui inclus dont personne n'a constaté le retrait — ils ne sont dans
 * aucune facture tant qu'on ne l'a pas fait. Tout ce qui attend, le plus
 * ancien en tête, sans découpe par mois : c'est une liste de choses à faire,
 * et le compte de l'onglet est celui de la table (décidé par Hugo le
 * 2026-12-06). Le numéro ouvre la fiche dans un panneau, la liste reste
 * derrière. Une livraison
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
 * droit, la liste se lit et les gestes sont masqués. Une ligne qu'une
 * proposition attend le dit (« Annulation proposée, à valider ») dès que la
 * liste est relue — après la proposition, sans recharger la page — et
 * n'offre pas d'en proposer une seconde.
 */
@Component({
  selector: 'app-unconfirmed-deliveries-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLinkComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './unconfirmed-deliveries-tab.html',
  styleUrl: './unconfirmed-deliveries-tab.scss',
})
export class UnconfirmedDeliveriesTab {
  /** Le client cherché, posé par la page au-dessus des onglets. */
  readonly search = input('');

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  /** « Par l'arrêt de sa tournée » : la page ouvre l'onglet « Arrêts ouverts ». */
  readonly openStops = output();

  /** La liste servie, moins les lignes enregistrées ici même (cf. `recorded`). */
  protected readonly orders = computed<readonly UnconfirmedDeliveryView[]>(() => {
    const recorded = this.recorded();
    return this.served().filter((order) => !recorded.has(order.orderId));
  });
  private readonly served = signal<readonly UnconfirmedDeliveryView[]>([]);
  /**
   * Les commandes dont le retrait vient d'être enregistré depuis cet onglet.
   * La commande se solde un instant plus tard, par un abonné durable du
   * retrait : une relecture faite aussitôt la rend encore « à constater ». La
   * ligne reste donc retirée tant que l'onglet est ouvert.
   */
  private readonly recorded = signal<ReadonlySet<string>>(new Set());
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);

  protected readonly canWrite = computed(() =>
    this.permissions.can('b2b_accounting_adjustments:write'),
  );
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: UnconfirmedRow): string => row.orderId;
  /** Le tri de la table : par jour demandé d'abord, le plus ancien en tête. */
  protected readonly sort = signal<FoldTableSort>({ key: 'day', dir: 'asc' });
  /** Ce qui attend, toutes lignes comprises : le compte de l'onglet. */
  readonly countChange = output<number>();

  /** « 7 commandes », ou « 2 sur 7 » quand une recherche en écarte. */
  protected readonly countLabel = computed(() => {
    const shown = this.rows().length;
    const all = this.orders().length;
    const noun = all > 1 ? 'commandes' : 'commande';
    return shown === all ? `${all} ${noun}` : `${shown} sur ${all} ${noun}`;
  });

  protected readonly rows = computed<readonly UnconfirmedRow[]>(() =>
    sortRows(
      this.unsortedRows().filter((row) =>
        matchesClient(this.search(), [row.clientName, row.legalName]),
      ),
      this.sort(),
    ),
  );

  private readonly unsortedRows = computed<readonly UnconfirmedRow[]>(() =>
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
      this.served.set((await this.api.unconfirmedDeliveries()).orders);
      this.countChange.emit(this.orders().length);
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
    // La ligne sort tout de suite, et ne revient pas sur une relecture faite
    // avant que la commande soit soldée.
    this.recorded.update((ids) => new Set([...ids, order.orderId]));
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

  /**
   * Le numéro : la fiche dans un panneau à droite. Un geste fait dans la fiche
   * peut avoir soldé la commande : la table se relit à la fermeture.
   */
  protected async openOrder(orderId: string): Promise<void> {
    await openOrderSheet(this.panels, orderId);
    await this.load();
  }

  /** Un clic sur un en-tête : la même colonne inverse le sens, une autre trie en montant. */
  protected sortBy(key: string): void {
    const current = this.sort();
    this.sort.set({
      key,
      dir: current.key === key && current.dir === 'asc' ? 'desc' : 'asc',
    });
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

/** Compare les noms de client à la française, sans tenir compte des majuscules ni des accents. */
const CLIENT_ORDER = new Intl.Collator('fr', { sensitivity: 'base' });

/**
 * Trie les lignes par jour demandé ou par client ; à égalité, le jour puis le
 * numéro de commande, pour un ordre stable.
 */
function sortRows(rows: readonly UnconfirmedRow[], sort: FoldTableSort): readonly UnconfirmedRow[] {
  const sign = sort.dir === 'desc' ? -1 : 1;
  const byDay = (a: UnconfirmedRow, b: UnconfirmedRow): number =>
    a.order.serviceDay.localeCompare(b.order.serviceDay);
  const byNumber = (a: UnconfirmedRow, b: UnconfirmedRow): number =>
    a.order.orderNumber.localeCompare(b.order.orderNumber);
  return [...rows].sort((a, b) => {
    const first =
      sort.key === 'company' ? CLIENT_ORDER.compare(a.clientName, b.clientName) : byDay(a, b);
    return sign * first || byDay(a, b) || byNumber(a, b);
  });
}

/**
 * Les trois lignes du client, toujours (décidé par Hugo le 2026-11-30) :
 * l'enseigne en gras — la raison sociale quand il n'y en a pas —, puis la
 * raison sociale, puis « Voir la fiche ».
 */
function clientOf(order: UnconfirmedDeliveryView): {
  readonly clientName: string;
  readonly legalName: string;
} {
  const trade = order.companyTradeName.trim();
  return { clientName: trade === '' ? order.companyName : trade, legalName: order.companyName };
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
