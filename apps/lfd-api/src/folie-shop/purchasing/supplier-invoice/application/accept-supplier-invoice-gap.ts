import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoicedItemNotFoundError } from "../domain/errors/supplier-invoice-errors.js";
import { InvoiceableItemsReader } from "../domain/ports/invoiceable-items.js";
import { SupplierInvoiceRepository } from "../domain/ports/supplier-invoice.repository.js";
import type { InvoiceGapKind } from "../domain/services/invoice-gaps.js";
import { SUPPLIER_INVOICE_FACTS } from "../domain/supplier-invoice-facts.js";
import { InvoiceFiguresSource } from "./invoice-figures-source.js";
import { citedItem, mutateInvoice } from "./supplier-invoice-support.js";

export interface AcceptGapPayload {
  readonly kind: InvoiceGapKind;
  /** Les pièces de l'écart, telles qu'on les a lues. */
  readonly pieces: number;
  readonly reason: string;
}

export class AcceptSupplierInvoiceGapCommand {
  constructor(
    readonly invoiceId: string,
    readonly orderItemId: string,
    readonly payload: AcceptGapPayload,
  ) {}
}

/**
 * Accepte un écart avec son motif (`plan-stock.md`, § 4.7). Le journal dit la
 * nature et les pièces, pas le motif : il peut citer un montant.
 */
@CommandHandler(AcceptSupplierInvoiceGapCommand)
export class AcceptSupplierInvoiceGapHandler implements ICommandHandler<
  AcceptSupplierInvoiceGapCommand,
  void
> {
  constructor(
    private readonly invoices: SupplierInvoiceRepository,
    private readonly items: InvoiceableItemsReader,
    private readonly figures: InvoiceFiguresSource,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute({ invoiceId, orderItemId, payload }: AcceptSupplierInvoiceGapCommand): Promise<void> {
    return mutateInvoice(
      { invoices: this.invoices, journal: this.journal, uow: this.uow },
      invoiceId,
      SUPPLIER_INVOICE_FACTS.gapAccepted,
      async (invoice) => {
        const figures = await this.figures.of(await this.items.itemsOf([orderItemId]));
        const own = figures.get(orderItemId);
        if (own === undefined) {
          throw new InvoicedItemNotFoundError(orderItemId);
        }
        return invoice.acceptGap(own, { ...payload, at: this.clock.now() })
          ? { ...citedItem(own.item), gap: payload.kind, pieces: payload.pieces }
          : null;
      },
    );
  }
}
