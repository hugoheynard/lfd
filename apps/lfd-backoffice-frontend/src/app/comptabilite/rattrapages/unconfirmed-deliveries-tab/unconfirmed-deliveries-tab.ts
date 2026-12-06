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
  FoldButtonIconComponent,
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
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { day, euros } from '../../invoice-dossier-format';
import {
  HandoverAdjustmentDialog,
  type HandoverAdjustmentDialogData,
} from '../../../commandes/rattrapages/handover-adjustment-dialog/handover-adjustment-dialog';
import {
  ObservedCancellationDialog,
  type KeptOrderChoice,
  type ObservedCancellationDialogData,
} from '../../../commandes/rattrapages/observed-cancellation-dialog/observed-cancellation-dialog';
import { matchesClient } from '../client-search';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'order', label: 'Commande' },
  { key: 'company', label: 'Client', sortable: true },
  { key: 'day', label: 'Jour demandé', sortable: true },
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
 * **Rattrapages › À constater** (doc `le-pointage-et-les-rattrapages.md`) :
 * les bons servis jusqu'à aujourd'hui inclus dont personne n'a constaté le retrait —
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
    FoldButtonIconComponent,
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

  /** Les mois (`AAAA-MM`) qui ont des bons à constater, du plus ancien au plus récent. */
  private readonly months = computed<readonly string[]>(() =>
    [...new Set(this.orders().map((order) => monthOf(order.serviceDay)))].sort(),
  );
  /** Le mois choisi ; `null` : le plus récent qui a des bons. */
  private readonly chosenMonth = signal<string | null>(null);
  /** Le mois montré : celui choisi s'il a encore des bons, sinon le plus récent. */
  protected readonly month = computed<string | null>(() => {
    const months = this.months();
    const chosen = this.chosenMonth();
    return chosen !== null && months.includes(chosen) ? chosen : (months.at(-1) ?? null);
  });
  protected readonly monthLabel = computed(() => {
    const month = this.month();
    return month === null ? '' : monthLabelOf(month);
  });
  protected readonly previousMonth = computed(() => this.neighbourMonth(-1));
  protected readonly nextMonth = computed(() => this.neighbourMonth(1));

  protected readonly rows = computed<readonly UnconfirmedRow[]>(() =>
    sortRows(
      this.unsortedRows().filter(
        (row) =>
          monthOf(row.order.serviceDay) === this.month() &&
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

  /** Une flèche : le mois d'avant ou d'après ; rien quand il n'y en a pas. */
  protected showMonth(month: string | null): void {
    if (month !== null) {
      this.chosenMonth.set(month);
    }
  }

  private neighbourMonth(step: -1 | 1): string | null {
    const months = this.months();
    const month = this.month();
    if (month === null) {
      return null;
    }
    return months[months.indexOf(month) + step] ?? null;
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

/** Longueur de `AAAA-MM`. */
const MONTH_LENGTH = 7;

/** `AAAA-MM` d'un jour `AAAA-MM-JJ`. */
function monthOf(day: string): string {
  return day.slice(0, MONTH_LENGTH);
}

/** « novembre 2026 » : un mois civil, sans fuseau. */
const MONTH_FORMAT = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function monthLabelOf(month: string): string {
  return MONTH_FORMAT.format(new Date(`${month}-01T00:00:00.000Z`));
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
