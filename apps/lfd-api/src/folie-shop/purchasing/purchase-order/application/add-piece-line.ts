import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { lineAddedDetail } from "./line-added-detail.js";
import { requireOrder, saveOrder } from "./purchase-order-support.js";
import { SkuStandingsReader } from "../../shared/domain/ports/sku-standings.reader.js";

export class AddPieceLineCommand {
  constructor(
    readonly orderId: string,
    readonly sku: string,
    readonly pieces: number,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Ajoute à un brouillon une ligne en pièces d'un SKU, et rend son
 * identifiant (`plan-stock.md`, § 4.3). Le SKU est lu au catalogue au geste
 * qui l'ajoute : il existe et n'est pas arrêté. Le prix se pose à part, sous
 * le droit de la valeur.
 */
@CommandHandler(AddPieceLineCommand)
export class AddPieceLineHandler implements ICommandHandler<AddPieceLineCommand, string> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly catalogue: SkuStandingsReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: AddPieceLineCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.purchase-order.add-piece-line",
        subject: intentSubject("folie-shop-purchase-order-line", {
          orderId: command.orderId,
          sku: command.sku,
          pieces: command.pieces,
        }),
      },
      CREATED_ID_REPLAY,
      async (seal) => {
        const standings = await this.catalogue.sellabilityOf([command.sku.trim()]);
        return this.uow.run(async () => {
          const order = await requireOrder(this.orders, command.orderId);
          const line = order.addPieceLine({
            lineId: this.ids.next(),
            itemId: this.ids.next(),
            sku: command.sku,
            pieces: command.pieces,
            standings,
          });
          await saveOrder(
            { orders: this.orders, journal: this.journal },
            order,
            PURCHASE_ORDER_FACTS.lineAdded,
            lineAddedDetail(line),
          );
          await seal(line.id);
          return line.id;
        });
      },
    );
  }
}
