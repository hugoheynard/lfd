import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { SupplierNameHolders } from "../domain/ports/supplier-name-holders.js";
import { SupplierRepository } from "../domain/ports/supplier.repository.js";
import { SUPPLIER_FACTS } from "../domain/supplier-facts.js";
import { assertNameFree, requireSupplier, saveSupplier } from "./supplier-support.js";

export class RestoreSupplierCommand {
  constructor(readonly supplierId: string) {}
}

/**
 * Remet un fournisseur archivé en service, si aucun autre en service ne
 * porte son nom entre-temps. Restaurer un fournisseur en service ne fait rien.
 */
@CommandHandler(RestoreSupplierCommand)
export class RestoreSupplierHandler implements ICommandHandler<RestoreSupplierCommand, void> {
  constructor(
    private readonly suppliers: SupplierRepository,
    private readonly names: SupplierNameHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RestoreSupplierCommand): Promise<void> {
    await this.uow.run(async () => {
      const supplier = await requireSupplier(this.suppliers, command.supplierId);
      if (!supplier.restore()) {
        return;
      }
      await assertNameFree(this.names, supplier);
      await saveSupplier(
        { suppliers: this.suppliers, journal: this.journal },
        supplier,
        SUPPLIER_FACTS.restored,
      );
    });
  }
}
