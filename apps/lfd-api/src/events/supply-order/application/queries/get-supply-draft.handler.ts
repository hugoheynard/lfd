import type { EventFulfillmentView, EventSupplyDraftView } from "@lfd/backoffice-contracts";
import { ORDER_NOTE_MAX_LENGTH } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";
import { EventArticles } from "../../../channels/commerce/index.js";
import type { Event } from "../../../event/domain/entities/event.js";
import type { HeldFulfillment } from "../../../event/domain/value-objects/event-fulfillment.js";
import type { PurchaseOrderLine } from "../../../purchase-order/domain/value-objects/purchase-order-content.js";
import {
  type SupplyBasket,
  supplyBasket,
  supplyOrderNote,
} from "../../domain/services/supply-basket.js";
import { assertSuppliable, type SupplySubject } from "../../domain/services/supply-judgement.js";
import { SupplySubjects } from "../services/supply-subjects.js";
import { GetSupplyDraftQuery } from "./get-supply-draft.query.js";

/**
 * **Le brouillon de la commande de l'atelier.** Ce que le bon a figé vient du bon ; le
 * lieu et le client sont ceux d'aujourd'hui, que le bon ne garde pas. 404 sur un bon
 * inconnu ; un bon qui ne se commande pas dit pourquoi dans `blocked`.
 */
@QueryHandler(GetSupplyDraftQuery)
export class GetSupplyDraftHandler implements IQueryHandler<
  GetSupplyDraftQuery,
  EventSupplyDraftView
> {
  constructor(
    private readonly subjects: SupplySubjects,
    private readonly articles: EventArticles,
  ) {}

  async execute({ eventId, purchaseOrderId }: GetSupplyDraftQuery): Promise<EventSupplyDraftView> {
    const subject = await this.subjects.load(eventId, purchaseOrderId);
    const { event, purchaseOrder } = subject;
    const { id, orderId, number, version, content } = purchaseOrder.order;
    const { lines, leftOut } = await this.basketOf(content.lines);
    return {
      eventId: event.id,
      eventName: content.eventName,
      purchaseOrderId: id,
      number,
      version,
      organizerName: content.organizerName,
      day: content.day,
      time: content.time,
      fulfillment: fulfillmentView(event.heldOrder(orderId).snapshot.fulfillment),
      contact: contactView(event),
      orderNote: supplyOrderNote({ ...content, number }, lines, ORDER_NOTE_MAX_LENGTH),
      lines,
      leftOut,
      blocked: refusalOf(subject),
    };
  }

  private async basketOf(lines: readonly PurchaseOrderLine[]): Promise<SupplyBasket> {
    const skus = lines.flatMap(({ item }) => (item.kind === "article" ? [item.sku] : []));
    const shelf = skus.length === 0 ? new Map() : await this.articles.resolve([...new Set(skus)]);
    return supplyBasket(
      lines,
      new Map([...shelf].map(([sku, { saleUnit }]) => [sku, saleUnit] as const)),
    );
  }
}

/** Les mots de la passation, pour le jour du bon ; toute autre erreur reste une panne. */
function refusalOf(subject: SupplySubject): string | null {
  try {
    assertSuppliable(subject, subject.purchaseOrder.order.content.day);
    return null;
  } catch (error) {
    if (error instanceof BusinessError || error instanceof ResourceNotFoundError) {
      return error.message;
    }
    throw error;
  }
}

function fulfillmentView(held: HeldFulfillment): EventFulfillmentView {
  return held.method === "pickup" ? held : { method: "delivery", address: held.address };
}

function contactView(event: Event): EventSupplyDraftView["contact"] {
  if (event.contact === null) {
    return null;
  }
  const { name, phone, email } = event.contact.contact;
  return { name, phone, email };
}
