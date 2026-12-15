import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { SupplierOpenInvoices } from "../domain/ports/supplier-open-invoices.js";
import { SupplierOpenOrders } from "../domain/ports/supplier-open-orders.js";
import { SupplierRepository } from "../domain/ports/supplier.repository.js";
import { SUPPLIER_FACTS } from "../domain/supplier-facts.js";
import { requireSupplier, saveSupplier } from "./supplier-support.js";

export class ArchiveSupplierCommand {
  constructor(readonly supplierId: string) {}
}

/**
 * Archive un fournisseur sans commande ouverte ni facture non validée
 * (`plan-stock.md`, § 4.1, § 4.7) ; le refus nomme ce qui le retient. Le
 * fournisseur est verrouillé avant qu'elles se lisent, et le brouillon d'une
 * commande ou d'une facture prend le même verrou : aucune ne naît entre la
 * lecture et l'archivage. Archiver un fournisseur archivé ne fait rien.
 */
@CommandHandler(ArchiveSupplierCommand)
export class ArchiveSupplierHandler implements ICommandHandler<ArchiveSupplierCommand, void> {
  constructor(
    private readonly suppliers: SupplierRepository,
    private readonly openOrders: SupplierOpenOrders,
    private readonly openInvoices: SupplierOpenInvoices,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ArchiveSupplierCommand): Promise<void> {
    await this.uow.run(async () => {
      const supplier = await requireSupplier(this.suppliers, command.supplierId);
      const orders = await this.openOrders.referencesOf(supplier.id);
      const invoices = await this.openInvoices.numbersOf(supplier.id);
      if (!supplier.archive(orders, invoices)) {
        return;
      }
      await saveSupplier(
        { suppliers: this.suppliers, journal: this.journal },
        supplier,
        SUPPLIER_FACTS.archived,
      );
    });
  }
}
