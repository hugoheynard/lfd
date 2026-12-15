import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ArrivedShipmentsReader, type AwaitedShipment } from "../../channels/purchasing/index.js";
import { ReceiptReader } from "../domain/ports/receipt.reader.js";

export class ListAwaitedShipmentsQuery {}

/**
 * Les conteneurs arrivés dont la réception n'est pas encore ouverte : le
 * dépôt les voit sans le droit des achats.
 */
@QueryHandler(ListAwaitedShipmentsQuery)
export class ListAwaitedShipmentsHandler implements IQueryHandler<
  ListAwaitedShipmentsQuery,
  readonly AwaitedShipment[]
> {
  constructor(
    private readonly shipments: ArrivedShipmentsReader,
    private readonly receipts: ReceiptReader,
  ) {}

  async execute(): Promise<readonly AwaitedShipment[]> {
    const awaiting = await this.shipments.awaiting();
    const opened = await this.receipts.openedFor(awaiting.map((shipment) => shipment.id));
    return awaiting.filter((shipment) => !opened.has(shipment.id));
  }
}
