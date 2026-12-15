import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { SupplierDetails } from "../domain/entities/supplier.js";
import { SupplierNameHolders } from "../domain/ports/supplier-name-holders.js";
import { SupplierRepository } from "../domain/ports/supplier.repository.js";
import { SUPPLIER_FACTS } from "../domain/supplier-facts.js";
import { assertNameFree, requireSupplier, saveSupplier } from "./supplier-support.js";

export class ChangeSupplierDetailsCommand {
  constructor(
    readonly supplierId: string,
    readonly details: SupplierDetails,
  ) {}
}

/**
 * Corrige ce qu'on dit d'un fournisseur : nom, pays, contact, devise,
 * délais. Les mêmes valeurs renvoyées ne s'écrivent pas. Les commandes déjà
 * écrites gardent la devise qu'elles ont copiée.
 */
@CommandHandler(ChangeSupplierDetailsCommand)
export class ChangeSupplierDetailsHandler implements ICommandHandler<
  ChangeSupplierDetailsCommand,
  void
> {
  constructor(
    private readonly suppliers: SupplierRepository,
    private readonly names: SupplierNameHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ChangeSupplierDetailsCommand): Promise<void> {
    await this.uow.run(async () => {
      const supplier = await requireSupplier(this.suppliers, command.supplierId);
      if (!supplier.changeDetails(command.details)) {
        return;
      }
      if (supplier.status === "active") {
        await assertNameFree(this.names, supplier);
      }
      await saveSupplier(
        { suppliers: this.suppliers, journal: this.journal },
        supplier,
        SUPPLIER_FACTS.detailsChanged,
      );
    });
  }
}
