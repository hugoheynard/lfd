import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ArrivedShipmentsReader } from "../../channels/purchasing/index.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { Receipt } from "../domain/entities/receipt.js";
import { ShipmentToReceiveNotFoundError } from "../domain/errors/receipt-errors.js";
import { ReceiptRepository } from "../domain/ports/receipt.repository.js";
import { RECEIPT_FACTS } from "../domain/receipt-facts.js";
import { journalReceipt, receivingBin } from "./receipt-support.js";

export class OpenReceiptCommand {
  constructor(
    readonly shipmentId: string,
    /** `null` : l'adresse de naissance de l'entrepôt. */
    readonly binId: string | null,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Ouvre la réception d'un conteneur arrivé, et rend son identifiant
 * (`plan-stock.md`, § 5.6). L'attendu se recopie ici : arrivé, le conteneur
 * ne change plus de contenu. Un conteneur n'a qu'une réception ; un double
 * clic rend celle qu'il a ouverte, par la clé d'intention.
 */
@CommandHandler(OpenReceiptCommand)
export class OpenReceiptHandler implements ICommandHandler<OpenReceiptCommand, string> {
  constructor(
    private readonly receipts: ReceiptRepository,
    private readonly shipments: ArrivedShipmentsReader,
    private readonly locations: StockLocationRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: OpenReceiptCommand): Promise<string> {
    const { shipmentId, binId } = command;
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.stock-receipt.open",
        subject: intentSubject("folie-shop-stock-receipt", { shipmentId, binId }),
      },
      CREATED_ID_REPLAY,
      async (seal) => {
        const receipt = await this.opened(command);
        await this.uow.run(async () => {
          await this.receipts.save(receipt);
          await journalReceipt(this.journal, receipt, RECEIPT_FACTS.opened, {
            shipmentId: receipt.shipmentId,
            warehouseId: receipt.warehouseId,
          });
          await seal(receipt.id);
        });
        return receipt.id;
      },
    );
  }

  private async opened(command: OpenReceiptCommand): Promise<Receipt> {
    const shipment = await this.shipments.announced(command.shipmentId);
    if (shipment === null) {
      throw new ShipmentToReceiveNotFoundError(command.shipmentId);
    }
    const warehouse = await requireLocation(this.locations, shipment.warehouseId);
    return Receipt.open({
      id: this.ids.next(),
      shipment,
      binId: receivingBin(warehouse, command.binId),
      openedAt: this.clock.now(),
      nextId: () => this.ids.next(),
    });
  }
}
