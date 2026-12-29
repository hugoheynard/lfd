import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from '@angular/core';
import {
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  type FoldTableColumn,
} from 'fold-ng';

import { formatEuro } from '../../format-money';
import { ClientCopyService } from '../../copy/client-copy.service';
import {
  isUnpriced,
  originLabelOf,
  type HistoryOrder,
  type OrderOrigin,
  type OrderPayment,
  type OrderRowStatus,
} from '../order-rows';
import { OrderDetail } from '../order-detail/order-detail';

/**
 * L'historique — un TABLEAU, parce qu'ici on compare.
 *
 * C'est la raison que donne le back-office pour sa propre liste de commandes, et
 * elle vaut pour le client : on ne vient pas lire une commande, on vient
 * retrouver laquelle. Les colonnes sont les siennes, plus « passée par » — un
 * compte multi-espaces doit pouvoir dire *qui* a commandé et *pour quelle
 * maison*.
 *
 * Le tableau lui-même est celui du système. Il l'a remplacé au moment où
 * `fold-data-table` a su ouvrir un tiroir de ligne : jusque-là il manquait LA
 * décision de cet écran — déplier dans la liste plutôt que naviguer — et une
 * table sans elle n'aurait pas été la même table. Ce composant ne garde donc
 * que ce qui lui appartient : ses colonnes, ses pastilles — et la NOTE, qui
 * survit à la fermeture du tiroir parce qu'elle vit ici et non dedans.
 *
 * Ce qu'on gagne au change et qu'on ne réécrit plus : l'en-tête collant, la
 * première colonne en `<th scope="row">`, la navigation aux flèches entre les
 * lignes, et le repli en cartes sur écran étroit.
 */
@Component({
  selector: 'app-history-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    OrderDetail,
  ],
  templateUrl: './history-table.html',
  styleUrl: './history-table.scss',
})
export class HistoryTable {
  readonly orders = input.required<readonly HistoryOrder[]>();

  /**
   * La liste porte des commandes de sites : la colonne « Site » paraît. L'écran
   * le lit sur la donnée, jamais sur un rôle.
   */
  readonly withSites = input(false);

  /**
   * La commande dont le tiroir s'ouvre d'office — le lien du courriel
   * (`/mes-commandes/:orderId`). Inconnue de la liste : rien ne s'ouvre.
   */
  readonly openOrderId = input<string | null>(null);

  /** La clé de ligne de cette commande, une fois la liste arrivée. */
  private readonly linkedKey = computed<string | null>(() => {
    const id = this.openOrderId();
    return id === null ? null : (this.orders().find((order) => order.id === id)?.reference ?? null);
  });

  /**
   * Les tiroirs ouverts. Repartent de la commande du lien quand elle apparaît ;
   * une relecture de la liste qui garde la même clé ne referme rien.
   */
  protected readonly expanded = linkedSignal<string | null, ReadonlySet<string | number>>({
    source: this.linkedKey,
    computation: (key) => (key === null ? new Set() : new Set([key])),
  });

  /**
   * Les cases à cocher du récapitulatif (lot R3 du plan du récapitulatif) —
   * l'écran ne les montre que dans une société : `GET /orders/mine` n'a pas de
   * récapitulatif (§6.8).
   */
  readonly selectable = input(false);

  /**
   * Les commandes cochées, par RÉFÉRENCE (la clé de ligne). La case d'en-tête
   * de la table coche tout ce qui est AFFICHÉ, et rien d'autre.
   */
  readonly selected = model<ReadonlySet<string | number>>(new Set());

  /** Le signalement — l'écran décide de la surface qui l'accueille. */
  readonly problemRaised = output<HistoryOrder>();

  /** Une commande annulée depuis son tiroir : l'écran relit la liste. */
  readonly orderCancelled = output<HistoryOrder>();
  /** La référence de commande d'une commande a changé depuis son tiroir. */
  readonly orderCorrected = output<HistoryOrder>();

  /** Relayé comme le signalement : la table ne va pas chercher de fichier. */
  readonly purchaseOrderRequested = output<HistoryOrder>();

  /** Relayé de même : le bon de livraison d'une commande remise. */
  readonly deliveryNoteRequested = output<HistoryOrder>();

  /** Relayé de même : le reçu d'une vente à un particulier. */
  readonly receiptRequested = output<HistoryOrder>();

  protected readonly t = inject(ClientCopyService).t;

  /** La note donnée, par commande — la maquette la garde le temps de la visite. */
  private readonly rated = signal<Readonly<Record<string, number>>>({});

  protected readonly columns = computed<readonly FoldTableColumn<HistoryOrder>[]>(() => {
    const copy = this.t().orders;
    // Le site, ou le compte principal lui-même pour ses propres commandes.
    const site: readonly FoldTableColumn<HistoryOrder>[] = this.withSites()
      ? [{ key: 'site', label: copy.colSite, value: (order) => order.site ?? order.org }]
      : [];
    return [
      { key: 'reference', label: copy.colOrder },
      ...site,
      // La colonne « Passée par » est partie : elle répétait le nom du compte à
      // chaque ligne. L'auteur FIGÉ d'une commande (`author`, depuis C1 du plan
      // des commandes des sites) se lit sous la référence, pas en colonne.
      { key: 'mode', label: copy.colMode },
      { key: 'date', label: copy.colDate },
      { key: 'status', label: copy.colStatus },
      { key: 'payment', label: copy.colPayment },
      // `numeric` porte les chiffres tabulaires ET le bord droit : un montant
      // en chiffres proportionnels ne s'aligne pas sous son voisin, et on ne
      // met des nombres dans un tableau que pour balayer la colonne.
      {
        key: 'total',
        label: copy.colTotal,
        numeric: true,
        // Au compte, le montant est HT et le dit (F5).
        // Sans montant à dire, le texte du régime à la place.
        value: (order) => {
          if (isUnpriced(order)) {
            return order.payment === 'billed_outside'
              ? copy.payBilledOutside
              : this.t().done.inHouse;
          }
          return order.pretax
            ? `${formatEuro(order.total)} ${copy.totalPretax}`
            : formatEuro(order.total);
        },
      },
    ];
  });

  /** Les libellés du châssis, dans la langue de l'app — pas ceux de fold. */
  protected readonly labels = computed(() => ({
    expandRow: this.t().orders.expand,
    collapseRow: this.t().orders.collapse,
    selectAll: this.t().orders.summary.selectAll,
    selectRow: this.t().orders.summary.selectRow,
  }));

  /** Le nom d'une case : la référence que le client lit. */
  protected readonly selectionLabel = (order: HistoryOrder): string =>
    `${this.t().orders.summary.selectRow} ${order.reference}`;

  protected readonly key = (order: HistoryOrder): string => order.reference;

  protected pieces(order: HistoryOrder): string {
    const copy = this.t().orders;
    const gifts = (order.gifts ?? []).reduce((sum, gift) => sum + gift.quantity, 0);
    const template =
      gifts === 0 ? copy.pieces : gifts === 1 ? copy.piecesGiftOne : copy.piecesGiftMany;
    return template.replace('{n}', String(order.pieces)).replace('{gift}', String(gifts));
  }

  protected rate(reference: string, value: number): void {
    this.rated.update((all) => ({ ...all, [reference]: value }));
  }

  protected rating(reference: string): number {
    return this.rated()[reference] ?? 0;
  }

  /** Ce que dit la pastille d'origine — le même libellé que le détail. */
  protected originLabel(origin: Exclude<OrderOrigin, ''>): string {
    return originLabelOf(origin, this.t().orders);
  }

  protected statusLabel(status: OrderRowStatus): string {
    const copy = this.t().orders;
    const labels: Record<OrderRowStatus, string> = {
      received: copy.statusReceived,
      bakery: copy.statusBakery,
      ready: copy.statusReady,
      route: copy.statusRoute,
      partlyDone: copy.statusPartlyDone,
      partlyDelivered: copy.statusPartlyDelivered,
      done: copy.statusDone,
      delivered: copy.statusDelivered,
      cancelled: copy.statusCancelled,
    };
    return labels[status];
  }

  protected paymentLabel(payment: OrderPayment): string {
    const copy = this.t().orders;
    const labels: Record<OrderPayment, string> = {
      account: copy.payAccount,
      card: copy.payCard,
      due: copy.payDue,
      refused: copy.payRefused,
      shop_till: copy.payShopTill,
      shop_till_prepaid: copy.payShopTillPrepaid,
      third_party_app: copy.payThirdPartyApp,
      billed_outside: copy.payBilledOutside,
      offline: copy.payOffline,
      in_house: copy.payInHouse,
    };
    return labels[payment];
  }
}
