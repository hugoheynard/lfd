import type { RevisableOrder } from "../../revision/domain/entities/order-revision.js";
import type { OrderFulfillmentInput } from "../entities/order-shapes.js";
import {
  CounterLinkSettlementRefusedError,
  EntryShortcutOffShelfError,
  ShelfDeliveryWithoutDepartureError,
  ShelfOrderNotPickupError,
  ShelfOrderNotTodayError,
  ShelfOrderRouteChangeError,
} from "../errors/shelf-order-errors.js";
import {
  SupplementWithoutDayError,
  SupplementWithoutStaffError,
} from "../errors/supplement-order-errors.js";
import {
  takenFromShelf,
  type ComposedSupply,
  type OrderEntryOrigin,
  type OrderEntryShortcut,
  type OrderSupply,
  type OrderSupplyDecision,
  type ShelfDeliverySource,
} from "../value-objects/order-supply.js";
import type { RevisedFulfillment } from "./fulfillment-promotion.js";

/**
 * **L'invariant de la marque, à la composition** — un `switch` exhaustif : une
 * marque neuve ne compile pas tant qu'elle n'est pas jugée ici.
 *
 * - `planned` : rien à juger.
 * - `shelf` (plan du jour J, §11.1, §12 « l'agrégat reçoit aujourd'hui ») :
 *   pour une journée donnée, et cette journée est aujourd'hui. Une commande
 *   `shelf` datée de demain ne serait jamais cuite — le plan ne la voit pas.
 *   Un retrait, ou une livraison quand la décision en ouvre la porte
 *   (`delivery`, saisie de l'équipe) et qu'un point fait départ des tournées.
 * - `after_the_fact` (`le-pointage-et-les-rattrapages.md`) : une saisie de
 *   l'équipe, pour une journée — celle de son origine. Le jour n'est pas
 *   comparé à aujourd'hui : il est passé, par définition.
 *
 * @throws {ShelfOrderNotPickupError} une livraison sur stock sans la porte de l'équipe.
 * @throws {ShelfDeliveryWithoutDepartureError} une livraison sur stock sans point de départ.
 * @throws {ShelfOrderNotTodayError} sur la vitrine, sans journée ou une autre qu'aujourd'hui.
 * @throws {SupplementWithoutStaffError} un complément sans saisie de l'équipe.
 * @throws {SupplementWithoutDayError} un complément sans journée.
 */
export function ensureSupplyFits(
  decision: ComposedSupply,
  fulfillment: OrderFulfillmentInput,
  requestedDeliveryDate: Date | null,
  placedByStaffId: string | null,
): void {
  switch (decision.supply) {
    case "planned":
      return;
    case "shelf":
      ensureShelfFits(decision, fulfillment, requestedDeliveryDate);
      return;
    case "after_the_fact":
      if (placedByStaffId === null) {
        throw new SupplementWithoutStaffError();
      }
      if (requestedDeliveryDate === null) {
        throw new SupplementWithoutDayError();
      }
      return;
  }
}

function ensureShelfFits(
  decision: Extract<OrderSupplyDecision, { supply: "shelf" }>,
  fulfillment: OrderFulfillmentInput,
  requestedDeliveryDate: Date | null,
): void {
  if (fulfillment.method !== "pickup") {
    if (decision.delivery === undefined) {
      throw new ShelfOrderNotPickupError();
    }
    if (decision.delivery.departureSiteId === null) {
      throw new ShelfDeliveryWithoutDepartureError();
    }
  }
  const serviceDay = dayOf(requestedDeliveryDate);
  if (serviceDay !== decision.today) {
    throw new ShelfOrderNotTodayError(serviceDay, decision.today);
  }
}

/**
 * **La vitrine source que la commande fige** : le point de retrait pour un
 * retrait, le point de départ des tournées pour une livraison — `null` hors
 * `shelf`. À lire après {@link ensureSupplyFits}, qui a refusé une livraison
 * sans point de départ.
 */
export function shelfSiteOf(
  decision: OrderSupplyDecision,
  fulfillment: OrderFulfillmentInput,
): string | null {
  if (decision.supply !== "shelf") {
    return null;
  }
  if (fulfillment.method === "pickup") {
    return fulfillment.pickupAddress?.siteId ?? null;
  }
  return decision.delivery?.departureSiteId ?? null;
}

/**
 * **La marque d'une saisie de l'équipe** (plan du jour J, §11.1, lot L4 ; le
 * raccourci, lot L6) : ce que l'écran envoie, `planned` s'il n'envoie rien.
 * Le « Retrait immédiat » n'existe que sur une `shelf` — la forme
 * {@link OrderSupplyDecision} le rend inexprimable ailleurs, et ce refus le
 * dit au vendeur plutôt que de l'oublier en silence. Le mode, la journée
 * et le point sont ensuite jugés par l'agrégat ({@link ensureSupplyFits}).
 *
 * `delivery` ouvre la livraison sur stock : c'est la seule porte qui la pose.
 * Le « Retrait immédiat » ne la reçoit jamais — le client est au comptoir.
 *
 * @throws {EntryShortcutOffShelfError} un raccourci sur une commande programmée.
 */
export function staffSupplyOf(
  requested: OrderSupply | undefined,
  shortcut: OrderEntryShortcut | undefined,
  today: string,
  delivery?: ShelfDeliverySource,
): OrderSupplyDecision {
  if (requested === "shelf") {
    if (shortcut !== undefined || delivery === undefined) {
      return { supply: "shelf", today, entryShortcut: shortcut ?? null };
    }
    return { supply: "shelf", today, entryShortcut: null, delivery };
  }
  if (shortcut !== undefined) {
    throw new EntryShortcutOffShelfError();
  }
  return { supply: "planned" };
}

/**
 * **La saisie vient-elle du comptoir ?** — l'origine déclarée `counter`, ou le
 * « Retrait immédiat », qui n'existe qu'au comptoir (Hugo, 2026-11-03, E4
 * étendu du plan `documentation/commandes/passation/commande-passee-par-l-equipe.md`).
 * Le raccourci reste un signal à lui seul : un écran plus ancien qui ne
 * déclare pas l'origine est toujours couvert.
 */
export function isCounterEntry(
  origin: OrderEntryOrigin | undefined,
  shortcut: OrderEntryShortcut | undefined,
): boolean {
  return origin === "counter" || shortcut === "immediate_pickup";
}

/**
 * **L'origine que garde une saisie de l'équipe** (Hugo, 2026-11-04) : le
 * comptoir si {@link isCounterEntry}, le commercial sinon — l'écran du
 * commercial n'envoie aucune origine.
 */
export function staffEntryOriginOf(
  origin: OrderEntryOrigin | undefined,
  shortcut: OrderEntryShortcut | undefined,
): OrderEntryOrigin {
  return isCounterEntry(origin, shortcut) ? "counter" : "commercial";
}

/**
 * **Le comptoir ne règle qu'au compte** (Hugo, 2026-11-03, E4 du plan
 * `documentation/commandes/passation/commande-passee-par-l-equipe.md`) — sur la vitrine
 * comme sur une commande programmée, dès que la saisie vient du comptoir
 * ({@link isCounterEntry}). Une commande offerte y passe : elle n'a rien à
 * encaisser, donc rien à régler au comptoir.
 *
 * @throws {CounterLinkSettlementRefusedError} un lien de règlement au comptoir.
 */
export function ensureCounterSettlement(
  settlement: "account" | "link" | "offered",
  atCounter: boolean,
): void {
  if (atCounter && settlement === "link") {
    throw new CounterLinkSettlementRefusedError();
  }
}

/**
 * **La révision d'une commande sur stock rejuge l'invariant** (§13, sérieux) :
 * ses lignes et ses quantités changent, ni son mode, ni sa journée, ni sa
 * vitrine source. Ce n'est pas `isQuantitiesOnly`, qui refuserait un article
 * nouveau. La vitrine d'un retrait est son point ; celle d'une livraison, le
 * point de départ figé à la passation, que la recomposition recopie sans
 * jamais le relire.
 *
 * @throws {ShelfOrderRouteChangeError} le mode, la journée ou le point de retrait change.
 */
export function ensureShelfKeepsRoute(order: RevisableOrder, after: RevisedFulfillment): void {
  if (!takenFromShelf(order.supply)) {
    return;
  }
  if (after.method !== order.fulfillment.method) {
    throw new ShelfOrderRouteChangeError(order.orderId, "method");
  }
  if (after.serviceDay !== order.serviceDay) {
    throw new ShelfOrderRouteChangeError(order.orderId, "date");
  }
  if (
    after.method === "pickup" &&
    after.pickupSiteId !== (order.shelfSiteId ?? order.fulfillment.pickupAddress?.siteId ?? null)
  ) {
    throw new ShelfOrderRouteChangeError(order.orderId, "pickup_point");
  }
}

// `@db.Date` composé à minuit UTC : le jour se relit tel quel.
function dayOf(date: Date | null): string | null {
  return date === null ? null : date.toISOString().slice(0, 10);
}
