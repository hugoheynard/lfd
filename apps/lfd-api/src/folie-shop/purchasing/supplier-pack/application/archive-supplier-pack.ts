import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { SupplierRepository } from "../../supplier/domain/ports/supplier.repository.js";
import { requireSupplier } from "../../supplier/application/supplier-support.js";
import { SupplierPackNotFoundError } from "../domain/errors/supplier-pack-errors.js";
import { SupplierPackRepository } from "../domain/ports/supplier-pack.repository.js";
import { SUPPLIER_PACK_FACTS, SUPPLIER_PACK_SUBJECT } from "../domain/supplier-pack-facts.js";

export class ArchiveSupplierPackCommand {
  constructor(readonly packId: string) {}
}

/**
 * Archive un carton (`plan-stock.md`, § 4.2) : il ne se commande plus, et les
 * commandes qui le portent gardent le contenu qu'elles ont développé.
 * Archiver un carton archivé ne fait rien.
 */
@CommandHandler(ArchiveSupplierPackCommand)
export class ArchiveSupplierPackHandler implements ICommandHandler<
  ArchiveSupplierPackCommand,
  void
> {
  constructor(
    private readonly packs: SupplierPackRepository,
    private readonly suppliers: SupplierRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ArchiveSupplierPackCommand): Promise<void> {
    await this.uow.run(async () => {
      const pack = await this.packs.load(command.packId);
      if (pack === null) {
        throw new SupplierPackNotFoundError(command.packId);
      }
      if (!pack.archive()) {
        return;
      }
      const supplier = await requireSupplier(this.suppliers, pack.supplierId);
      await this.packs.save(pack);
      await this.journal.append({
        type: SUPPLIER_PACK_FACTS.archived,
        subjectType: SUPPLIER_PACK_SUBJECT,
        subjectId: pack.id,
        payload: { subjectLabel: pack.reference, supplierId: supplier.id, supplier: supplier.name },
      });
    });
  }
}
