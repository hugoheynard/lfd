import { isExactWindow } from '@lfd/contracts';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowCardDirective,
  FoldDataTableRowDetailDirective,
  FoldIconComponent,
  type FoldTableColumn,
  type FoldTableSort,
  type FoldTableEmpty,
} from 'fold-ng';
import {
  ORDER_ORIGIN_LABELS,
  type AdminOrderCatchUp,
  type AdminOrderRow,
  type AdminOrderSort,
} from '@lfd/contracts';
import { type AccountAlertView, type SitePaletteEntryView } from '@lfd/backoffice-contracts';
import { isSortableColumn, nextSort } from './orders-table-sort';
import {
  formatCents,
  IN_HOUSE_AMOUNT_WORD,
  isPricedOrder,
  formatOrderDate,
  orderStatusLabel,
  orderStatusVariant,
  settlementStatusLabel,
  settlementStatusVariant,
} from '@lfd/b2b-ui/order';

import { ALERT_KIND_LABELS } from '../../shared/alerts/alert-kind-labels';
import { fulfillmentModeOf } from '../../shared/logistics-colors/fulfillment-mode';
import type { LogisticsCategory } from '../../shared/logistics-colors/logistics-category';
import { LogisticsSwatch } from '../../shared/logistics-colors/logistics-swatch/logistics-swatch';
import { entryOriginLabelOf } from '../order-entry-origin';
import { clienteleLabel } from '../order-list-filters';

/** « 14:32 », à l'heure de Paris. */
const PARIS_TIME = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Paris',
});

/** Ce qu'un rattrapage facture, en mots. */
const CATCH_UP_LABELS: Readonly<Record<AdminOrderCatchUp['kind'], string>> = {
  supplement: 'Articles en plus',
  substitution: 'Remplacement',
};

/**
 * **Le tableau des commandes staff**, partagé par la liste de toutes les
 * commandes (`/commandes`) et l'onglet Commandes d'un compte.
 *
 * Partagé parce que Hugo a demandé « le même esprit » (2026-10-12) : mêmes
 * colonnes, mêmes formats, mêmes badges — un commercial qui passe d'un écran à
 * l'autre ne doit pas réapprendre où lire un règlement. Ce qui diffère entre
 * les deux tient en deux entrées :
 *
 * - `wide` ajoute **qui** a commandé (et sa clientèle), **pour quand** et
 *   **par quel mode** (« Livraison », « Retrait Adroit », à la couleur
 *   logistique — `palette`) : dans
 *   un compte, le client est connu et la colonne serait la même partout ;
 * - `siteOf` ajoute la colonne « Site » d'un principal qui a des sous-comptes.
 *
 * Il ne charge rien et ne navigue nulle part : la page sait d'où viennent les
 * lignes et où mène un clic.
 */
@Component({
  selector: 'app-orders-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowCardDirective,
    FoldDataTableRowDetailDirective,
    FoldIconComponent,
    LogisticsSwatch,
  ],
  templateUrl: './orders-table.html',
  styleUrl: './orders-table.scss',
})
export class OrdersTable {
  readonly rows = input.required<readonly AdminOrderRow[]>();
  readonly caption = input.required<string>();
  readonly empty = input.required<FoldTableEmpty>();
  /** Le client et le jour de retrait ou de livraison, pour la liste de toutes les commandes. */
  readonly wide = input(false);
  /** Présent : une colonne « Site », et le libellé qu'elle porte pour chaque ligne. */
  readonly siteOf = input<((row: AdminOrderRow) => string) | null>(null);
  /** La palette des sites, d'où la couleur de la colonne « Mode » ; vide : teinte neutre. */
  readonly palette = input<readonly SitePaletteEntryView[]>([]);
  /** Le chargement en place, quand la page garde le tableau à l'écran pendant qu'elle relit. */
  readonly loading = input(false);

  /**
   * Les alertes de chaque commande de la page, par identifiant (onglet « À
   * vérifier », plan du visa des commandes, V4). Présent : chaque ligne se
   * déplie sur les siennes ; `null` : pas de tiroir.
   */
  readonly alerts = input<ReadonlyMap<string, readonly AccountAlertView[]> | null>(null);
  /** L'alerte dont l'acquittement est en vol — son bouton patiente. */
  readonly acknowledging = input<string | null>(null);

  /**
   * Les commandes pointées de la page ; `null` : pas de colonne « Pointée »
   * (pas le droit, ou la lecture a échoué).
   */
  readonly pointed = input<ReadonlySet<string> | null>(null);

  /**
   * L'ordre de la liste, marqué sur son en-tête ; `null` : la table ne se
   * trie pas (ses en-têtes ne sont pas des boutons).
   */
  readonly sort = input<FoldTableSort | null>(null);
  /** Un en-tête triable cliqué : l'ordre que la page doit demander au serveur. */
  readonly sorted = output<AdminOrderSort>();

  /** Le montant HT avant le TTC — demandé sur les commandes d'un compte. */
  readonly withSubtotal = input(false);

  readonly opened = output<AdminOrderRow>();
  /** « Acquitter » sur une alerte du tiroir : l'identifiant de l'alerte. */
  readonly acknowledged = output<string>();

  /**
   * Dans l'ordre où on les lit : ce qui identifie, qui, quand, où ça en est,
   * combien. Le montant à droite, seule colonne qu'on compare de haut en bas.
   */
  protected onSortChange(key: string): void {
    this.sorted.emit(nextSort(this.sort(), key));
  }

  protected readonly columns = computed<readonly FoldTableColumn[]>(() =>
    this.baseColumns().map((column) =>
      this.sort() !== null && isSortableColumn(column.key) ? { ...column, sortable: true } : column,
    ),
  );

  private readonly baseColumns = computed<readonly FoldTableColumn[]>(() => [
    // Les dates d'abord, puis qui, puis la référence (Hugo, 2026-10-12) :
    // on parcourt la table par le temps, la référence ne sert qu'à citer.
    { key: 'placedAt', label: 'Passée le', width: '9rem' },
    ...(this.wide()
      ? [
          { key: 'fulfillmentDay', label: 'Pour le', width: '9rem' },
          { key: 'mode', label: 'Mode', width: '12rem' },
        ]
      : []),
    ...(this.wide() ? [{ key: 'customer', label: 'Client' }] : []),
    ...(this.siteOf() !== null ? [{ key: 'site', label: 'Site' }] : []),
    { key: 'orderNumber', label: 'Commande' },
    { key: 'status', label: 'Avancement', width: '10rem' },
    { key: 'paymentStatus', label: 'Règlement', width: '10rem' },
    ...(this.withSubtotal()
      ? [{ key: 'subtotalCents', label: 'Total HT', width: '8rem', align: 'right' as const }]
      : []),
    { key: 'totalCents', label: 'Total TTC', width: '8rem', align: 'right' },
    ...(this.pointed() !== null
      ? [{ key: 'pointed', label: 'Pointée', width: '6rem', align: 'center' as const }]
      : []),
  ]);

  protected readonly rowKey = (row: AdminOrderRow): string => row.id;

  /**
   * Une commande **hors plan** (lot O3, `plan-reglages-commandes.md` §8.3) est
   * en alerte : reçue par l'équipe sur un plan arrêté, le fournil ne l'a pas
   * comptée tant que la journée n'est pas reprise.
   */
  protected readonly rowTone = (row: AdminOrderRow): 'alert' | null =>
    row.offPlan ? 'alert' : null;

  /** Les alertes d'une ligne, celles qui attendent d'abord. */
  protected alertsOf(row: AdminOrderRow): readonly AccountAlertView[] {
    const alerts = this.alerts()?.get(row.id) ?? [];
    return [...alerts].sort(
      (a, b) => Number(a.acknowledgedAt !== null) - Number(b.acknowledgedAt !== null),
    );
  }

  /** « 2 alertes » sur la ligne, tant qu'il en reste à acquitter ; `null` sinon. */
  protected pendingAlerts(row: AdminOrderRow): string | null {
    const count = (this.alerts()?.get(row.id) ?? []).filter(
      (a) => a.acknowledgedAt === null,
    ).length;
    if (count === 0) {
      return null;
    }
    return count === 1 ? '1 alerte' : `${count} alertes`;
  }

  protected alertTitle(alert: AccountAlertView): string {
    return ALERT_KIND_LABELS[alert.kind].title;
  }

  /**
   * « Articles en plus de ORD-48 », « Remplacement de ORD-48 » : le geste d'abord,
   * puis la commande qu'il complète (décidé par Hugo le 2026-12-23).
   */
  protected catchUp(row: AdminOrderRow): string | null {
    return row.catchUp === undefined
      ? null
      : `${CATCH_UP_LABELS[row.catchUp.kind]} de ${row.catchUp.originOrderNumber}`;
  }

  /**
   * « Vérifié · Prénom Nom » quand la commande porte un visa en cours ;
   * « Vérifié » seul quand l'annuaire ne connaît plus son auteur.
   */
  protected reviewed(row: AdminOrderRow): string | null {
    const review = row.review ?? null;
    if (review === null) {
      return null;
    }
    return review.byName === null ? 'Vérifié' : `Vérifié · ${review.byName}`;
  }

  protected date(row: AdminOrderRow): string {
    return formatOrderDate(row.placedAt);
  }

  /** L'heure de passation, à l'heure de Paris — quel que soit le fuseau du poste. */
  protected placedTime(row: AdminOrderRow): string {
    return PARIS_TIME.format(new Date(row.placedAt));
  }

  /**
   * L'heure du service : la fenêtre figée sur la commande (« 09:00 – 11:00 »,
   * « avant 11:00 »), `null` s'il n'y en a pas. Montrée quelle que soit sa
   * provenance : un `default` est l'heure d'ouverture du point recopiée à la
   * passation — c'est bien quand on sert, pas une promesse faite au client.
   */
  protected serviceTime(row: AdminOrderRow): string | null {
    const window = row.fulfillmentWindow;
    if (window === null) {
      return null;
    }
    if (isExactWindow(window)) {
      return `à ${window.end} précises`;
    }
    return window.start === null ? `avant ${window.end}` : `${window.start} – ${window.end}`;
  }

  protected site(row: AdminOrderRow): string {
    return this.siteOf()?.(row) ?? '';
  }

  protected clientele(row: AdminOrderRow): string | null {
    return clienteleLabel(row.clientele);
  }

  /**
   * Le mode, à la couleur de sa catégorie logistique (Hugo, 2026-10-14) :
   * « Livraison », ou « Retrait <site> » — la règle vit dans
   * `fulfillmentModeOf`, partagée avec la Supervision. Le libellé reste celui
   * du MODE, sans la clientèle, que la colonne Client dit déjà.
   */
  protected mode(row: AdminOrderRow): LogisticsCategory {
    return fulfillmentModeOf(row, this.palette());
  }

  protected day(row: AdminOrderRow): string | null {
    return row.fulfillmentDay === null ? null : formatOrderDate(row.fulfillmentDay);
  }

  /** « Interne » pour une commande interne : elle ne montre aucun montant. */
  protected total(row: AdminOrderRow): string {
    return isPricedOrder(row) ? formatCents(row.totalCents) : IN_HOUSE_AMOUNT_WORD;
  }

  /** Le HT, « Interne » aussi pour une commande interne. */
  protected subtotal(row: AdminOrderRow): string {
    return isPricedOrder(row) ? formatCents(row.subtotalCents) : IN_HOUSE_AMOUNT_WORD;
  }

  protected status(row: AdminOrderRow): string {
    return orderStatusLabel(row);
  }

  protected statusTone(row: AdminOrderRow): ReturnType<typeof orderStatusVariant> {
    return orderStatusVariant(row.status);
  }

  protected payment(row: AdminOrderRow): string {
    return settlementStatusLabel(row);
  }

  /**
   * Réglée par carte : le régime `paid` ne naît que d'un encaissement en
   * ligne (carte, ou lien de paiement), seul moyen que notre système
   * encaisse — au compte et à la caisse de la boutique ont leurs régimes.
   */
  /**
   * Offerte : rien n'est facturé, donc rien n'est à pointer. Une commande à
   * total nul (une remise, un bon de fidélité) reste une vente, et une
   * commande interne se refacture au restaurant : les deux se pointent
   * (Hugo, 2026-11-30).
   */
  protected pointingIrrelevant(row: AdminOrderRow): boolean {
    return row.settlement === 'offered';
  }

  protected paidByCard(row: AdminOrderRow): boolean {
    return row.settlement === 'paid';
  }

  protected paymentTone(row: AdminOrderRow): ReturnType<typeof settlementStatusVariant> {
    return settlementStatusVariant(row);
  }

  /**
   * La provenance, sauf quand c'est le cas normal — cf. `OrderRow`. Une saisie
   * de l'équipe dit d'où elle vient quand on le sait (2026-11-04).
   */
  protected origin(row: AdminOrderRow): string | null {
    if (row.origin === 'self_service') {
      return null;
    }
    return entryOriginLabelOf(row.entryOrigin) ?? ORDER_ORIGIN_LABELS[row.origin];
  }
}
