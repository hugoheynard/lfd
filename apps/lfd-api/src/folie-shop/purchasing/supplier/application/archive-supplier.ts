import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { SupplierOpenInvoices } from "../domain/ports/supplier-open-invoices.js";
import { SupplierOpenOrders } from "../domain/ports/supplier-open-orders.js";
import { SupplierOpenReturns } from "../domain/ports/supplier-open-returns.js";
import { SupplierRepository } from "../domain/ports/supplier.repository.js";
import { SUPPLIER_FACTS } from "../domain/supplier-facts.js";
import { requireSupplier, saveSupplier } from "./supplier-support.js";

export class ArchiveSupplierCommand {
  constructor(readonly supplierId: string) {}
}

/**
 * Archive un fournisseur sans commande ouverte, ni facture non validée, ni
 * retour ouvert (`plan-stock.md`, § 4.1, § 4.7, § 4.8) ; le refus nomme ce qui
 * le retient. Le fournisseur est verrouillé avant qu'ils se lisent, et le
 * brouillon de chacun prend le même verrou : aucun ne naît entre la
 * lecture et l'archivage. Archiver un fournisseur archivé ne fait rien.
 */
@CommandHandler(ArchiveSupplierCommand)
export class ArchiveSupplierHandler implements ICommandHandler<ArchiveSupplierCommand, void> {
  constructor(
    private readonly suppliers: SupplierRepository,
    private readonly openOrders: SupplierOpenOrders,
    private readonly openInvoices: SupplierOpenInvoices,
    private readonly openReturns: SupplierOpenReturns,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ArchiveSupplierCommand): Promise<void> {
    await this.uow.run(async () => {
      const supplier = await requireSupplier(this.suppliers, command.supplierId);
      const orders = await this.openOrders.referencesOf(supplier.id);
      const invoices = await this.openInvoices.numbersOf(supplier.id);
      const returns = await this.openReturns.referencesOf(supplier.id);
      if (!supplier.archive(orders, invoices, returns)) {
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
