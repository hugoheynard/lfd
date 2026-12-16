import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SupplierReturnReferences } from "../../../stock/channels/index.js";
import { PurchaseOrderReader } from "../../purchase-order/domain/ports/purchase-order.reader.js";
import { requireSupplier } from "../../supplier/application/supplier-support.js";
import { SupplierRepository } from "../../supplier/domain/ports/supplier.repository.js";
import { SupplierReturn, type OriginOrder } from "../domain/entities/supplier-return.js";
import { ReturnedOrderNotFoundError } from "../domain/errors/supplier-return-errors.js";
import { SupplierReturnRepository } from "../domain/ports/supplier-return.repository.js";
import { SUPPLIER_RETURN_FACTS } from "../domain/supplier-return-facts.js";
import { saveReturn } from "./supplier-return-support.js";

export interface DraftSupplierReturnPayload {
  readonly supplierId: string;
  /** La commande d'origine ; `null` : on ne la connaît pas. */
  readonly orderId: string | null;
}

export class DraftSupplierReturnCommand {
  constructor(
    readonly payload: DraftSupplierReturnPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Commence un retour au fournisseur et rend son identifiant (`plan-stock.md`,
 * § 4.8). Il verrouille le fournisseur, comme son archivage : aucun retour ne
 * naît entre la lecture de ses retours et son archivage.
 */
@CommandHandler(DraftSupplierReturnCommand)
export class DraftSupplierReturnHandler implements ICommandHandler<
  DraftSupplierReturnCommand,
  string
> {
  constructor(
    private readonly returns: SupplierReturnRepository,
    private readonly suppliers: SupplierRepository,
    private readonly orders: PurchaseOrderReader,
    private readonly references: SupplierReturnReferences,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DraftSupplierReturnCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.supplier-return.draft",
        subject: intentSubject("folie-shop-supplier-return", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.draft(command.payload, seal),
    );
  }

  private async draft(
    payload: DraftSupplierReturnPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const order = payload.orderId === null ? null : await this.originOf(payload.orderId);
    const now = this.clock.now();
    return this.uow.run(async () => {
      const supplier = await requireSupplier(this.suppliers, payload.supplierId);
      const supplierReturn = SupplierReturn.draft({
        id: this.ids.next(),
        reference: await this.references.next(now),
        supplier,
        order,
        draftedAt: now,
      });
      await saveReturn(
        { returns: this.returns, journal: this.journal },
        supplierReturn,
        SUPPLIER_RETURN_FACTS.drafted,
        { supplierId: supplier.id, supplier: supplier.name, order: order?.reference ?? null },
      );
      await seal(supplierReturn.id);
      return supplierReturn.id;
    });
  }

  /** Sans verrou : passée, une commande le reste, et garde son fournisseur. */
  private async originOf(orderId: string): Promise<OriginOrder> {
    const order = await this.orders.one(orderId);
    if (order === null) {
      throw new ReturnedOrderNotFoundError(orderId);
    }
    const { id, reference, supplierId, placedAt } = order;
    return { id, reference, supplierId, placed: placedAt !== null };
  }
}
