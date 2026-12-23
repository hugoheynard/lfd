import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { ClientOrderReceiptReader } from "../../domain/ports/client-order-receipt.reader.js";
import { GetOrderReceiptAvailabilityQuery } from "./get-order-receipt-availability.query.js";

/**
 * Dit au client si sa commande a un reçu ; `null` quand elle n'est pas celle
 * d'un particulier. Lue pour le détail d'une commande, jamais ligne à ligne
 * dans une liste.
 */
@QueryHandler(GetOrderReceiptAvailabilityQuery)
export class GetOrderReceiptAvailabilityHandler implements IQueryHandler<
  GetOrderReceiptAvailabilityQuery,
  boolean | null
> {
  constructor(private readonly receipts: ClientOrderReceiptReader) {}

  execute(query: GetOrderReceiptAvailabilityQuery): Promise<boolean | null> {
    return this.receipts.availableTo(query.orderId, query.actorUserId);
  }
}
