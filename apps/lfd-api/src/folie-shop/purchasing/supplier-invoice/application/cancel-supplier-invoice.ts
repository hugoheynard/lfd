import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SupplierInvoiceRepository } from "../domain/ports/supplier-invoice.repository.js";
import { SUPPLIER_INVOICE_FACTS } from "../domain/supplier-invoice-facts.js";
import { mutateInvoice } from "./supplier-invoice-support.js";

export class CancelSupplierInvoiceCommand {
  constructor(readonly invoiceId: string) {}
}

/**
 * Abandonne un brouillon (`plan-stock.md`, § 4.7) : il reste écrit, et son
 * numéro redevient libre. Annuler deux fois ne fait rien.
 */
@CommandHandler(CancelSupplierInvoiceCommand)
export class CancelSupplierInvoiceHandler implements ICommandHandler<
  CancelSupplierInvoiceCommand,
  void
> {
  constructor(
    private readonly invoices: SupplierInvoiceRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute({ invoiceId }: CancelSupplierInvoiceCommand): Promise<void> {
    return mutateInvoice(
      { invoices: this.invoices, journal: this.journal, uow: this.uow },
      invoiceId,
      SUPPLIER_INVOICE_FACTS.cancelled,
      (invoice) => Promise.resolve(invoice.cancel(this.clock.now()) ? {} : null),
    );
  }
}
