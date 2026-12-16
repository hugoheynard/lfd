import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { SupplierPackNotFoundError } from "../../supplier-pack/domain/errors/supplier-pack-errors.js";
import { SupplierPackRepository } from "../../supplier-pack/domain/ports/supplier-pack.repository.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { lineAddedDetail } from "./line-added-detail.js";
import { requireOrder, saveOrder } from "./purchase-order-support.js";
import { SkuStandingsReader } from "../../shared/domain/ports/sku-standings.reader.js";

export class AddPackLineCommand {
  constructor(
    readonly orderId: string,
    readonly packId: string,
    readonly packCount: number,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Ajoute à un brouillon une ligne en cartons du fournisseur de la commande,
 * développée en pièces par SKU au moment du geste, et rend son identifiant
 * (`plan-stock.md`, § 4.2–4.3). Chaque SKU du carton est relu au catalogue :
 * une déclinaison arrêtée depuis la déclaration du carton ne se commande plus.
 */
@CommandHandler(AddPackLineCommand)
export class AddPackLineHandler implements ICommandHandler<AddPackLineCommand, string> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly packs: SupplierPackRepository,
    private readonly catalogue: SkuStandingsReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: AddPackLineCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.purchase-order.add-pack-line",
        subject: intentSubject("folie-shop-purchase-order-line", {
          orderId: command.orderId,
          packId: command.packId,
          packCount: command.packCount,
        }),
      },
      CREATED_ID_REPLAY,
      (seal) => this.add(command, seal),
    );
  }

  private async add(
    command: AddPackLineCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const pack = await this.packs.load(command.packId);
    if (pack === null) {
      throw new SupplierPackNotFoundError(command.packId);
    }
    const standings = await this.catalogue.sellabilityOf(pack.lines.map((line) => line.sku));
    return this.uow.run(async () => {
      const order = await requireOrder(this.orders, command.orderId);
      const line = order.addPackLine({
        lineId: this.ids.next(),
        nextItemId: () => this.ids.next(),
        pack,
        packCount: command.packCount,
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
  }
}
