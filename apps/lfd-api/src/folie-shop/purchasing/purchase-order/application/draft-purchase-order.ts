import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ActiveWarehousesReader } from "../../../stock/channels/index.js";
import { requireSupplier } from "../../supplier/application/supplier-support.js";
import { SupplierRepository } from "../../supplier/domain/ports/supplier.repository.js";
import { PurchaseOrder } from "../domain/entities/purchase-order.js";
import { PurchaseOrderNumbering } from "../domain/ports/purchase-order-numbering.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { purchaseOrderReference } from "../domain/value-objects/purchase-order-reference.js";
import { saveOrder } from "./purchase-order-support.js";

export interface DraftPurchaseOrderPayload {
  readonly supplierId: string;
  readonly destinationLocationId: string;
  /** `null` : le jour du brouillon plus les délais du fournisseur. */
  readonly estimatedArrivalOn: string | null;
  readonly supplierReference: string | null;
}

export class DraftPurchaseOrderCommand {
  constructor(
    readonly payload: DraftPurchaseOrderPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Commence une commande fournisseur et rend son identifiant
 * (`plan-stock.md`, § 4.3). Le fournisseur est en service ; la destination
 * est un entrepôt en service, lu par la porte du stock. La référence prend le
 * numéro suivant de l'année de Paris, dans la transaction de l'écriture ; le
 * double clic est tenu par la clé d'intention.
 */
@CommandHandler(DraftPurchaseOrderCommand)
export class DraftPurchaseOrderHandler implements ICommandHandler<
  DraftPurchaseOrderCommand,
  string
> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly suppliers: SupplierRepository,
    private readonly warehouses: ActiveWarehousesReader,
    private readonly numbering: PurchaseOrderNumbering,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DraftPurchaseOrderCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.purchase-order.draft",
        subject: intentSubject("folie-shop-purchase-order", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.draft(command.payload, seal),
    );
  }

  private async draft(
    payload: DraftPurchaseOrderPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const names = await this.warehouses.namesOf([payload.destinationLocationId]);
    const now = this.clock.now();
    const today = instantToLocal(now).day;
    return this.uow.run(async () => {
      const supplier = await requireSupplier(this.suppliers, payload.supplierId);
      const year = Number(today.slice(0, 4));
      const order = PurchaseOrder.draft({
        id: this.ids.next(),
        reference: purchaseOrderReference(year, await this.numbering.next(year)),
        supplier,
        destination: {
          id: payload.destinationLocationId,
          name: names.get(payload.destinationLocationId) ?? null,
        },
        estimatedArrivalOn: payload.estimatedArrivalOn,
        supplierReference: payload.supplierReference,
        today,
        draftedAt: now,
      });
      await saveOrder(
        { orders: this.orders, journal: this.journal },
        order,
        PURCHASE_ORDER_FACTS.drafted,
        {
          supplierId: supplier.id,
          supplier: supplier.name,
          destinationId: payload.destinationLocationId,
          estimatedArrivalOn: order.estimatedArrivalOn,
        },
      );
      await seal(order.id);
      return order.id;
    });
  }
}
