import type { EventLineState } from "../../../event/domain/entities/event-line.js";
import type { HeldOrderDetails } from "../../../event/domain/entities/event-order.js";
import type {
  PurchaseOrderContent,
  PurchaseOrderHandover,
  PurchaseOrderLine,
} from "../value-objects/purchase-order-content.js";
import type { PurchaseOrderRecipient } from "../value-objects/purchase-order-recipient.js";

/** L'événement tel qu'il est maintenant, vu depuis un fournisseur d'une commande. */
export interface PurchaseOrderSource {
  readonly eventName: string;
  /** L'entité qui commande, sous son nom d'aujourd'hui. */
  readonly organizerName: string | null;
  readonly order: HeldOrderDetails;
  /** Le dernier enregistrement de la commande, donc de son adresse. */
  readonly orderSavedAt: Date;
  /** Toutes les lignes en vigueur de la commande, dans l'ordre. */
  readonly lines: readonly EventLineState[];
  /** Le client sans compte, s'il y en a un. */
  readonly contact: { readonly name: string; readonly phone: string | null } | null;
  /** Le client enregistré, s'il y en a un. */
  readonly companyName: string | null;
  readonly supplier: { readonly id: string; readonly name: string };
}

/** Le contenu qu'on figerait maintenant : l'heure peut encore y manquer. */
export interface PreparedContent extends Omit<PurchaseOrderContent, "time"> {
  readonly time: string | null;
}

/** Ce qu'on émettrait maintenant. */
export interface PurchaseOrderDraft {
  readonly content: PreparedContent;
  readonly recipient: PurchaseOrderRecipient;
  /** Absent d'un bon émis : il ne dit pas de quand date son adresse. */
  readonly addressSavedAt?: Date;
}

/**
 * **Compose le bon d'un fournisseur** depuis l'événement, sans rien refuser :
 * l'émission et l'affichage des écarts partent du même texte. Seules ses lignes y
 * entrent, une entité ne voit pas celles des autres.
 */
export function purchaseOrderDraft(source: PurchaseOrderSource): PurchaseOrderDraft {
  const { order, supplier } = source;
  return {
    content: {
      eventName: source.eventName,
      organizerName: source.organizerName,
      orderName: order.name,
      day: order.day.value,
      time: order.time,
      handover: handoverOf(order),
      supplierName: supplier.name,
      lines: source.lines.filter((line) => line.supplierId === supplier.id).map(lineOf),
    },
    recipient: recipientOf(source),
    addressSavedAt: source.orderSavedAt,
  };
}

function handoverOf({ fulfillment }: HeldOrderDetails): PurchaseOrderHandover {
  return fulfillment.method === "pickup"
    ? { method: "pickup", pickupName: fulfillment.pickupName }
    : { method: "delivery" };
}

function lineOf({ id, section, label, item, quantity, note }: EventLineState): PurchaseOrderLine {
  return { lineId: id, section, label, item, quantity, note };
}

/** Un retrait ne nomme personne : le nom de l'événement suffit au fournisseur. */
function recipientOf(source: PurchaseOrderSource): PurchaseOrderRecipient {
  const { fulfillment } = source.order;
  if (fulfillment.method === "pickup") {
    return { kind: "none" };
  }
  if (fulfillment.address === null) {
    return { kind: "erased", at: fulfillment.erasedAt };
  }
  return {
    kind: "known",
    name: blankToNull(source.contact?.name ?? source.companyName),
    phone: blankToNull(source.contact?.phone ?? null),
    address: fulfillment.address,
  };
}

function blankToNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}
