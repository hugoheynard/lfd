import type {
  EventOrderView,
  EventSupplyOrderState,
  EventSupplyOrderView,
} from '@lfd/backoffice-contracts';

import { eventDayLabel } from './event-format';
import type { PurchaseOrderRow } from './event-purchase-orders';

/**
 * **La commande passée à l'atelier depuis un bon**, telle que l'événement la montre
 * (`documentation/evenements/plan-bons-de-commande.md`, § 5) : une au plus en
 * vigueur, toutes versions du bon confondues.
 */

/** Ce que la carte propose à l'équipe : `first`, `again` après une annulation, ou rien. */
export type SupplyOffer = 'first' | 'again' | 'none';

/** Où en est l'atelier sur son bon. */
export interface SupplyStanding {
  /** La dernière commande passée, annulée comprise. */
  readonly order: EventSupplyOrderView | null;
  readonly offer: SupplyOffer;
  /** Le bon à commander ; `null` : aucun n'est en vigueur. */
  readonly bonId: string | null;
  /** L'événement a changé depuis le bon : la commande partirait sans ces changements. */
  readonly reissueFirst: boolean;
  /** Le bon a une version de plus que celle de la commande en cours. */
  readonly outdated: boolean;
  /** Le bon est annulé, et sa commande continue. */
  readonly orphaned: boolean;
  /** Le jour de la commande, quand il n'est plus celui de l'événement. */
  readonly otherDay: string | null;
}

const STATES: Readonly<
  Record<EventSupplyOrderState, { label: string; badge: 'info' | 'success' | 'neutral' }>
> = {
  open: { label: 'En cours', badge: 'info' },
  done: { label: 'Remise', badge: 'success' },
  cancelled: { label: 'Annulée', badge: 'neutral' },
};

export function supplyStateOf({ state }: EventSupplyOrderView): (typeof STATES)['open'] {
  return STATES[state];
}

/**
 * `null` : ce fournisseur n'est pas l'atelier, et n'a aucune commande. La commande
 * se rattache par son bon, sans la liste des fournisseurs : elle se lit aussi
 * en lecture seule.
 */
export function supplyStandingOf(
  { supplyOrder, day }: Pick<EventOrderView, 'supplyOrder' | 'day'>,
  { supplierId, versions }: Pick<PurchaseOrderRow, 'supplierId' | 'versions'>,
  workshops: ReadonlySet<string>,
): SupplyStanding | null {
  const mine = versions.some(({ id }) => id === supplyOrder?.purchaseOrderId);
  const order = mine ? supplyOrder : null;
  if (order === null && !workshops.has(supplierId)) {
    return null;
  }
  const latest = versions[0];
  const live = latest?.status === 'issued' ? latest : null;
  const running = order?.state === 'open' ? order : null;
  const orderable = live !== null && (order === null || order.state === 'cancelled');
  return {
    order,
    offer: !orderable ? 'none' : order === null ? 'first' : 'again',
    bonId: live?.id ?? null,
    reissueFirst: orderable && live.pendingChanges.length > 0,
    outdated: running !== null && live !== null && live.version > running.purchaseOrderVersion,
    orphaned: running !== null && live === null,
    otherDay: order === null || order.state === 'cancelled' || order.day === day ? null : order.day,
  };
}

/** L'atelier doit encore la faire ou la remettre : l'API refuse de déplacer ou de retirer. */
export function runningSupplyOrder({
  supplyOrder,
}: Pick<EventOrderView, 'supplyOrder'>): EventSupplyOrderView | null {
  return supplyOrder?.state === 'open' ? supplyOrder : null;
}

/** « ORD-0042 (Buffet), ORD-0051 (Brunch) » ; vide si aucune n'est en cours. */
export function runningSupplyLabel(
  orders: readonly Pick<EventOrderView, 'name' | 'supplyOrder'>[],
): string {
  return orders
    .flatMap((order) => {
      const running = runningSupplyOrder(order);
      return running === null ? [] : [`${running.orderNumber} (${order.name})`];
    })
    .join(', ');
}

/** « La commande est au samedi 2 janvier 2027, l'événement au jeudi 31 décembre 2026. » */
export function otherDaySentence(orderDay: string, eventDay: string): string {
  return `La commande est au ${eventDayLabel(orderDay)}, mais l’événement la prévoit le ${eventDayLabel(eventDay)}. Corrigez l’une ou l’autre.`;
}

/** L'adresse de la saisie, et ce qui la préremplit. */
export function supplyEntryParams(
  eventId: string,
  orderId: string,
  bonId: string,
): Record<string, string> {
  return {
    evenement: eventId,
    bon: bonId,
    retour: `/evenements/${eventId}/commandes/${orderId}/produits`,
  };
}
