import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { SupplierRepository } from "../../supplier/domain/ports/supplier.repository.js";
import { requireSupplier } from "../../supplier/application/supplier-support.js";
import { SupplierPack, type PackLine } from "../domain/entities/supplier-pack.js";
import { SupplierPackRepository } from "../domain/ports/supplier-pack.repository.js";
import { SUPPLIER_PACK_FACTS, SUPPLIER_PACK_SUBJECT } from "../domain/supplier-pack-facts.js";
import { SkuStandingsReader } from "../../shared/domain/ports/sku-standings.reader.js";

export interface DeclareSupplierPackPayload {
  readonly supplierId: string;
  readonly reference: string;
  readonly barcode: string | null;
  readonly lines: readonly PackLine[];
}

export class DeclareSupplierPackCommand {
  constructor(
    readonly payload: DeclareSupplierPackPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Déclare un carton d'un fournisseur en service et rend son identifiant
 * (`plan-stock.md`, § 4.2). Chaque SKU est lu au catalogue : il existe et
 * n'est pas arrêté. Le double clic est tenu par la clé d'intention.
 */
@CommandHandler(DeclareSupplierPackCommand)
export class DeclareSupplierPackHandler implements ICommandHandler<
  DeclareSupplierPackCommand,
  string
> {
  constructor(
    private readonly packs: SupplierPackRepository,
    private readonly suppliers: SupplierRepository,
    private readonly catalogue: SkuStandingsReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DeclareSupplierPackCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.supplier-pack.declare",
        subject: intentSubject("folie-shop-supplier-pack", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.declare(command.payload, seal),
    );
  }

  private async declare(
    payload: DeclareSupplierPackPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const standings = await this.catalogue.sellabilityOf(
      payload.lines.map((line) => line.sku.trim()),
    );
    return this.uow.run(async () => {
      const supplier = await requireSupplier(this.suppliers, payload.supplierId);
      const pack = SupplierPack.declare({ id: this.ids.next(), supplier, standings, ...payload });
      await this.packs.save(pack);
      await this.journal.append({
        type: SUPPLIER_PACK_FACTS.declared,
        subjectType: SUPPLIER_PACK_SUBJECT,
        subjectId: pack.id,
        payload: {
          subjectLabel: pack.reference,
          supplierId: supplier.id,
          supplier: supplier.name,
          lines: pack.lines.map((line) => ({ sku: line.sku, pieces: line.pieces })),
        },
      });
      await seal(pack.id);
      return pack.id;
    });
  }
}
