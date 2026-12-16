import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StockRevaluationDesk } from "../../../stock/channels/index.js";
import { SupplierReader } from "../../supplier/domain/ports/supplier.reader.js";
import { InvoiceableItemsHold } from "../domain/ports/invoiceable-items.js";
import { SupplierInvoiceRepository } from "../domain/ports/supplier-invoice.repository.js";
import { ValidatedInvoiceLines } from "../domain/ports/validated-invoice-lines.js";
import { SUPPLIER_INVOICE_FACTS } from "../domain/supplier-invoice-facts.js";
import { InvoiceFiguresSource } from "./invoice-figures-source.js";
import { requireInvoice, saveInvoice } from "./supplier-invoice-support.js";

export class ReverseSupplierInvoiceCommand {
  constructor(
    readonly invoiceId: string,
    readonly reason: string,
  ) {}
}

/** Elle touche autant d'articles que la validation : la transaction grandit avec la facture. */
const REVERSAL_TIMEOUT_MS = 30_000;

/**
 * **Contre-passe une facture validée par erreur** (`plan-stock.md`, § 4.7) :
 * elle ne compte plus, et l'opposé de ce qu'elle avait écrit s'écrit au stock et
 * en écart, dans la même transaction, le stock n'en rendant jamais plus qu'il
 * n'en avait reçu. Les verrous de la validation, dans le même ordre :
 * la facture, les commandes, la valeur des articles. Lancée deux fois, une
 * seule passe. Le journal dit le geste, pas le motif : il peut citer un montant.
 */
@CommandHandler(ReverseSupplierInvoiceCommand)
export class ReverseSupplierInvoiceHandler implements ICommandHandler<
  ReverseSupplierInvoiceCommand,
  void
> {
  constructor(
    private readonly invoices: SupplierInvoiceRepository,
    private readonly items: InvoiceableItemsHold,
    private readonly figures: InvoiceFiguresSource,
    private readonly validated: ValidatedInvoiceLines,
    private readonly stock: StockRevaluationDesk,
    private readonly suppliers: SupplierReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ invoiceId, reason }: ReverseSupplierInvoiceCommand): Promise<void> {
    await this.uow.run(() => this.reverse(invoiceId, reason), { timeoutMs: REVERSAL_TIMEOUT_MS });
  }

  private async reverse(invoiceId: string, reason: string): Promise<void> {
    const invoice = await requireInvoice(this.invoices, invoiceId);
    const figures = await this.figures.of(await this.items.hold(invoice.orderItemIds));
    const priceGaps = invoice.reverse(figures, {
      reason,
      at: this.clock.now(),
      validatedLines: await this.validated.on(invoice.orderItemIds),
    });
    if (priceGaps.length > 0) {
      await this.stock.reversePriceGaps(invoice.id, priceGaps);
    }
    const supplier = await this.suppliers.one(invoice.supplierId);
    await saveInvoice(
      { invoices: this.invoices, journal: this.journal },
      invoice,
      SUPPLIER_INVOICE_FACTS.reversed,
      {
        supplierId: invoice.supplierId,
        supplier: supplier?.name ?? invoice.supplierId,
        pieces: invoice.pieces,
      },
    );
  }
}
