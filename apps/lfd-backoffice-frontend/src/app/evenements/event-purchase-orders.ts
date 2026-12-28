import type {
  EventOrderView,
  EventPurchaseOrderChange,
  EventPurchaseOrderStatus,
  EventPurchaseOrderView,
} from '@lfd/backoffice-contracts';

import { addressErased, stampLabel } from './event-format';
import type { EventStep } from './event-steps';

/**
 * Où en est un fournisseur : `none`, rien d'émis ; `current`, son bon dit ce qui
 * est enregistré ; `late`, l'événement a changé depuis ; `cancelled`, son
 * dernier bon est annulé.
 */
export type PurchaseOrderState = 'none' | 'current' | 'late' | 'cancelled';

/** Un fournisseur de la commande : ses lignes enregistrées et ses bons. */
export interface PurchaseOrderRow {
  readonly supplierId: string;
  readonly supplierName: string;
  readonly lineCount: number;
  /** Ses lignes à compléter, nommées : « ligne 3 (Mini pizzas) ». */
  readonly incomplete: readonly string[];
  readonly state: PurchaseOrderState;
  /** Toutes ses versions, la plus récente d'abord. */
  readonly versions: readonly EventPurchaseOrderView[];
  /** La version que la prochaine émission portera. */
  readonly nextVersion: number;
}

type OrderFacts = Pick<EventOrderView, 'lines' | 'purchaseOrders'>;

/** Une rangée par fournisseur qui a des lignes enregistrées, puis ceux qui n'ont plus qu'un bon. */
export function purchaseOrderRows(order: OrderFacts): readonly PurchaseOrderRow[] {
  const ids = [...order.lines, ...order.purchaseOrders].flatMap(({ supplierId }) =>
    supplierId === null ? [] : [supplierId],
  );
  return [...new Set(ids)].map((supplierId) => rowOf(order, supplierId));
}

function rowOf(order: OrderFacts, supplierId: string): PurchaseOrderRow {
  const lines = order.lines.filter((line) => line.supplierId === supplierId);
  const versions = order.purchaseOrders.filter((bon) => bon.supplierId === supplierId);
  const latest = versions[0];
  return {
    supplierId,
    supplierName: lines[0]?.supplierName ?? latest?.supplierName ?? 'Fournisseur inconnu',
    lineCount: lines.length,
    incomplete: order.lines.flatMap((line, index) =>
      line.supplierId === supplierId && line.incomplete
        ? [`ligne ${String(index + 1)} (${line.label})`]
        : [],
    ),
    state: stateOf(latest),
    versions,
    nextVersion: (latest?.version ?? 0) + 1,
  };
}

function stateOf(latest: EventPurchaseOrderView | undefined): PurchaseOrderState {
  if (latest === undefined) return 'none';
  if (latest.status !== 'issued') return 'cancelled';
  return latest.pendingChanges.length > 0 ? 'late' : 'current';
}

export function stateLabel({ state, versions }: PurchaseOrderRow): string {
  const latest = versions[0];
  if (latest === undefined) return 'Pas encore émis';
  if (state === 'late') return 'À réémettre';
  return state === 'cancelled'
    ? 'Annulé'
    : `Émis v${String(latest.version)} le ${stampLabel(latest.issuedAt)}`;
}

/** Un bon reste à émettre : le premier, la version suivante, ou celui d'après une annulation. */
export function canBeIssued(row: PurchaseOrderRow): boolean {
  return row.state !== 'current' && (row.lineCount > 0 || row.state === 'late');
}

/** Ce qui retient l'émission chez ce fournisseur, avec le geste de sortie ; `null` si rien. */
export function issueBlocker(row: PurchaseOrderRow): string | null {
  if (row.lineCount === 0) {
    return 'Plus aucun produit enregistré pour ce fournisseur : annulez ce bon, ou confiez-lui un produit.';
  }
  return row.incomplete.length === 0
    ? null
    : `À compléter avant d’émettre : ${row.incomplete.join(', ')}.`;
}

/** Ce qui retient tous les bons d'une commande, et l'étape où le régler. */
export interface IssueHold {
  readonly key: 'organizer' | 'time' | 'address';
  readonly sentence: string;
  readonly action: string;
  readonly step: EventStep;
}

/** L'API refuse d'émettre dans ces cas : l'écran le dit avant le clic, avec le chemin. */
export function issueHolds(
  { time, fulfillment }: Pick<EventOrderView, 'time' | 'fulfillment'>,
  organized: boolean,
): readonly IssueHold[] {
  const holds: IssueHold[] = [];
  if (!organized) {
    holds.push({
      key: 'organizer',
      sentence: 'L’organisateur manque : un bon dit quelle entité du groupe commande.',
      action: 'Choisir l’organisateur',
      step: 'evenement',
    });
  }
  if (time === null) {
    holds.push({
      key: 'time',
      sentence: 'L’heure de remise manque : aucun bon ne peut partir sans elle.',
      action: 'Modifier la commande',
      step: 'commandes',
    });
  }
  if (addressErased(fulfillment)) {
    holds.push({
      key: 'address',
      sentence:
        'L’adresse de livraison a été effacée : modifiez la commande pour en saisir une autre.',
      action: 'Saisir une adresse',
      step: 'commandes',
    });
  }
  return holds;
}

/**
 * Les bons que « Émettre tous les bons » ferait partir ; vide s'il y en a moins
 * de deux, ou si l'un d'eux est retenu. Un bon annulé n'y revient pas : quelqu'un
 * l'a voulu, il se réémet un par un.
 */
export function issuableTogether(rows: readonly PurchaseOrderRow[]): readonly PurchaseOrderRow[] {
  const waiting = rows.filter(({ state }) => state === 'none' || state === 'late');
  return waiting.length > 1 && waiting.every((row) => issueBlocker(row) === null) ? waiting : [];
}

/** Les lignes que personne ne fournit, par leur numéro ; vide s'il n'y en a pas. */
export function unassignedSentence(lines: EventOrderView['lines']): string {
  const ranks = lines.flatMap(({ supplierId }, index) =>
    supplierId === null ? [String(index + 1)] : [],
  );
  if (ranks.length === 0) return '';
  return ranks.length === 1
    ? `Ligne ${ranks.join()} sans fournisseur : elle ne part sur aucun bon.`
    : `Lignes ${ranks.join(', ')} sans fournisseur : elles ne partent sur aucun bon.`;
}

/** « Ajouté : Mini pizzas, 80 pièces » ; « Modifié : Heure de remise, 17:30 → 18:00 ». */
export function changeSentence({ kind, label, from, to }: EventPurchaseOrderChange): string {
  if (kind === 'changed') {
    return `Modifié : ${label}, ${from ?? 'vide'} → ${to ?? 'vide'}`;
  }
  const value = kind === 'added' ? to : from;
  const what = value === null ? label : `${label}, ${value}`;
  return `${kind === 'added' ? 'Ajouté' : 'Retiré'} : ${what}`;
}

const STATUS_WORDS: Readonly<Record<EventPurchaseOrderStatus, string>> = {
  issued: 'en vigueur',
  replaced: 'remplacée',
  cancelled: 'annulée',
};

/** « Version 2, en vigueur, émise le 28/12/2026 14:05 ». */
export function versionLabel({ version, status, issuedAt }: EventPurchaseOrderView): string {
  return `Version ${String(version)}, ${STATUS_WORDS[status]}, émise le ${stampLabel(issuedAt)}`;
}

/** Le nom du fichier : le numéro ne change pas d'une version à l'autre. */
export function purchaseOrderFileName({ number, version }: EventPurchaseOrderView): string {
  return `${number}-v${String(version)}.pdf`;
}

/** Un bon en vigueur retient la commande : l'API refuse de la retirer. */
export function hasLivePurchaseOrder({
  purchaseOrders,
}: Pick<EventOrderView, 'purchaseOrders'>): boolean {
  return purchaseOrders.some(({ status }) => status === 'issued');
}

/** Le repère d'une commande : « 2 bons émis, dont 1 à réémettre ». */
export function purchaseOrdersLabel({
  purchaseOrders,
}: Pick<EventOrderView, 'purchaseOrders'>): string {
  const live = purchaseOrders.filter(({ status }) => status === 'issued');
  const late = live.filter(({ pendingChanges }) => pendingChanges.length > 0).length;
  if (live.length === 0) return 'Aucun';
  if (late === live.length) return `${String(late)} à réémettre`;
  const issued = live.length === 1 ? '1 bon émis' : `${String(live.length)} bons émis`;
  return late === 0 ? issued : `${issued}, dont ${String(late)} à réémettre`;
}
