import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { InvoiceableItemsReader } from "../domain/ports/invoiceable-items.js";
import { SupplierInvoiceRepository } from "../domain/ports/supplier-invoice.repository.js";
import { SUPPLIER_INVOICE_FACTS } from "../domain/supplier-invoice-facts.js";
import { citedItem, mutateInvoice, requireItem } from "./supplier-invoice-support.js";

export class SetSupplierInvoiceLineCommand {
  constructor(
    readonly invoiceId: string,
    readonly orderItemId: string,
    readonly pieces: number,
    readonly unitPriceMinor: number,
  ) {}
}

/**
 * Pose ce que la facture demande pour un article de commande
 * (`plan-stock.md`, § 4.7). Sans verrou sur la commande : passée, elle garde
 * son fournisseur, sa devise et ses prix, et la validation relit le reste.
 */
@CommandHandler(SetSupplierInvoiceLineCommand)
export class SetSupplierInvoiceLineHandler implements ICommandHandler<
  SetSupplierInvoiceLineCommand,
  void
> {
  constructor(
    private readonly invoices: SupplierInvoiceRepository,
    private readonly items: InvoiceableItemsReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: SetSupplierInvoiceLineCommand): Promise<void> {
    const { invoiceId, orderItemId, pieces, unitPriceMinor } = command;
    return mutateInvoice(
      { invoices: this.invoices, journal: this.journal, uow: this.uow },
      invoiceId,
      SUPPLIER_INVOICE_FACTS.lineSet,
      async (invoice) => {
        const item = requireItem(await this.items.itemsOf([orderItemId]), orderItemId);
        return invoice.setLine(item, { pieces, unitPriceMinor })
          ? { ...citedItem(item), pieces }
          : null;
      },
    );
  }
}
