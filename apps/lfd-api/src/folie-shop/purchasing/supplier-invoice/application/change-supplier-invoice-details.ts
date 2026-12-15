import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoiceNumberHolders } from "../domain/ports/invoice-number-holders.js";
import { SupplierInvoiceRepository } from "../domain/ports/supplier-invoice.repository.js";
import { SUPPLIER_INVOICE_FACTS } from "../domain/supplier-invoice-facts.js";
import { assertNumberFree, mutateInvoice } from "./supplier-invoice-support.js";

export class ChangeSupplierInvoiceDetailsCommand {
  constructor(
    readonly invoiceId: string,
    readonly number: string,
    readonly issuedOn: string,
  ) {}
}

/** Corrige le numéro ou la date d'un brouillon (`plan-stock.md`, § 4.7). */
@CommandHandler(ChangeSupplierInvoiceDetailsCommand)
export class ChangeSupplierInvoiceDetailsHandler implements ICommandHandler<
  ChangeSupplierInvoiceDetailsCommand,
  void
> {
  constructor(
    private readonly invoices: SupplierInvoiceRepository,
    private readonly numbers: InvoiceNumberHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute({ invoiceId, number, issuedOn }: ChangeSupplierInvoiceDetailsCommand): Promise<void> {
    const today = instantToLocal(this.clock.now()).day;
    return mutateInvoice(
      { invoices: this.invoices, journal: this.journal, uow: this.uow },
      invoiceId,
      SUPPLIER_INVOICE_FACTS.detailsChanged,
      async (invoice) => {
        if (!invoice.changeDetails({ number, issuedOn, today })) {
          return null;
        }
        await assertNumberFree(this.numbers, invoice);
        return { issuedOn: invoice.issuedOn };
      },
    );
  }
}
