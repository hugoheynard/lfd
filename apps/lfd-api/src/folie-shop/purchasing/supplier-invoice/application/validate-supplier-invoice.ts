import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StockRevaluationDesk } from "../../../stock/channels/index.js";
import { SupplierReader } from "../../supplier/domain/ports/supplier.reader.js";
import { InvoiceableItemsHold } from "../domain/ports/invoiceable-items.js";
import { SupplierInvoiceRepository } from "../domain/ports/supplier-invoice.repository.js";
import { SUPPLIER_INVOICE_FACTS } from "../domain/supplier-invoice-facts.js";
import { InvoiceFiguresSource } from "./invoice-figures-source.js";
import { requireInvoice, saveInvoice } from "./supplier-invoice-support.js";

export class ValidateSupplierInvoiceCommand {
  constructor(readonly invoiceId: string) {}
}

/** Une facture porte des centaines de lignes : la transaction grandit avec elle. */
const VALIDATION_TIMEOUT_MS = 30_000;

/**
 * **Valide une facture fournisseur** (`plan-stock.md`, § 4.7) : le
 * rapprochement se fige, et ses écarts de prix revalorisent le stock dans la
 * même transaction. Définitif : une seconde validation est refusée.
 *
 * L'ordre des verrous compte : la facture, les commandes par identifiant, puis
 * la valeur des articles par SKU, que l'écriture au stock prend. Deux factures
 * sur la même commande passent l'une après l'autre, et la seconde compte les
 * pièces que la première couvre ; une réception en cours de validation aussi.
 */
@CommandHandler(ValidateSupplierInvoiceCommand)
export class ValidateSupplierInvoiceHandler implements ICommandHandler<
  ValidateSupplierInvoiceCommand,
  void
> {
  constructor(
    private readonly invoices: SupplierInvoiceRepository,
    private readonly items: InvoiceableItemsHold,
    private readonly figures: InvoiceFiguresSource,
    private readonly stock: StockRevaluationDesk,
    private readonly suppliers: SupplierReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ invoiceId }: ValidateSupplierInvoiceCommand): Promise<void> {
    await this.uow.run(
      async () => {
        const invoice = await requireInvoice(this.invoices, invoiceId);
        const figures = await this.figures.of(await this.items.hold(invoice.orderItemIds));
        const priceGaps = invoice.validate(figures, this.clock.now());
        if (priceGaps.length > 0) {
          await this.stock.settlePriceGaps(invoice.id, priceGaps);
        }
        const supplier = await this.suppliers.one(invoice.supplierId);
        await saveInvoice(
          { invoices: this.invoices, journal: this.journal },
          invoice,
          SUPPLIER_INVOICE_FACTS.validated,
          {
            supplierId: invoice.supplierId,
            supplier: supplier?.name ?? invoice.supplierId,
            pieces: invoice.pieces,
          },
        );
      },
      { timeoutMs: VALIDATION_TIMEOUT_MS },
    );
  }
}
