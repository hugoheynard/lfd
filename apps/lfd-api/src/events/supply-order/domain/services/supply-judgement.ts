import type { Event } from "../../../event/domain/entities/event.js";
import type { PurchaseOrderWithHistory } from "../../../purchase-order/domain/ports/purchase-order.reader.js";
import type { LinkedOrderStanding, SupplyOrderFile } from "../entities/supply-order-file.js";
import {
  SupplyCustomerMissingError,
  SupplyEventMovedError,
  SupplyNotWorkshopError,
  SupplyOtherDayError,
  SupplyPurchaseOrderClosedError,
  SupplyRegisteredCustomerError,
} from "../errors/supply-order-errors.js";

/** Tout ce qu'il faut pour dire si un bon se commande, lu au même instant. */
export interface SupplySubject {
  readonly event: Event;
  readonly purchaseOrder: PurchaseOrderWithHistory;
  readonly file: SupplyOrderFile;
  /** La commande du lien en vigueur ; `null` sans lien. */
  readonly linked: LinkedOrderStanding | null;
}

/**
 * **Ce bon se commande-t-il à l'atelier, pour ce jour ?** La même règle avant de
 * composer la commande, dans la transaction qui l'écrit et sur le brouillon.
 *
 * @throws {SupplyNotWorkshopError} le bon est pour une autre entité.
 * @throws {SupplyPurchaseOrderClosedError} il est remplacé ou annulé.
 * @throws {EventArchivedError} l'événement est archivé.
 * @throws {EventOrderNotFoundError} la commande de l'événement est retirée.
 * @throws {SupplyRegisteredCustomerError} le client a un compte, ou l'événement est interne.
 * @throws {SupplyCustomerMissingError} le client sans compte a été effacé.
 * @throws {SupplyEventMovedError} l'événement a changé de jour depuis le bon.
 * @throws {SupplyOtherDayError} le jour n'est pas celui du bon.
 * @throws {SupplyAlreadyOrderedError} une commande est passée, et n'est pas annulée.
 */
export function assertSuppliable(subject: SupplySubject, day: string): void {
  const { event, file, linked } = subject;
  const { order, supplierKind } = subject.purchaseOrder;
  const { number, version, status, content } = order;
  if (supplierKind !== "workshop") {
    throw new SupplyNotWorkshopError(number, content.supplierName);
  }
  if (status !== "issued") {
    throw new SupplyPurchaseOrderClosedError(number, version, status);
  }
  const eventDay = event.orderToSupply(order.orderId).day.value;
  assertBilledOutside(event);
  if (eventDay !== content.day) {
    throw new SupplyEventMovedError(number, content.day, eventDay);
  }
  if (day !== content.day) {
    throw new SupplyOtherDayError(number, content.day, day);
  }
  file.assertFree(linked);
}

/** Un client enregistré à côté d'un client sans compte compte encore : l'équipe n'a pas tranché. */
function assertBilledOutside(event: Event): void {
  if (event.orderTerms !== null || event.purpose.kind === "internal") {
    throw new SupplyRegisteredCustomerError(event.name.value);
  }
  if (event.contact === null) {
    throw new SupplyCustomerMissingError(event.name.value);
  }
}
