import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { requireSupplier } from "../../supplier/application/supplier-support.js";
import { SupplierRepository } from "../../supplier/domain/ports/supplier.repository.js";
import { SupplierInvoice } from "../domain/entities/supplier-invoice.js";
import { InvoiceNumberHolders } from "../domain/ports/invoice-number-holders.js";
import { SupplierInvoiceRepository } from "../domain/ports/supplier-invoice.repository.js";
import { SUPPLIER_INVOICE_FACTS } from "../domain/supplier-invoice-facts.js";
import { assertNumberFree, saveInvoice } from "./supplier-invoice-support.js";

export interface DraftSupplierInvoicePayload {
  readonly supplierId: string;
  readonly number: string;
  readonly issuedOn: string;
  readonly currencyCode: string;
}

export class DraftSupplierInvoiceCommand {
  constructor(
    readonly payload: DraftSupplierInvoicePayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Commence une facture fournisseur et rend son identifiant (`plan-stock.md`,
 * § 4.7). Elle verrouille le fournisseur, comme son archivage : aucune facture
 * ne naît entre la lecture de ses factures et son archivage.
 */
@CommandHandler(DraftSupplierInvoiceCommand)
export class DraftSupplierInvoiceHandler implements ICommandHandler<
  DraftSupplierInvoiceCommand,
  string
> {
  constructor(
    private readonly invoices: SupplierInvoiceRepository,
    private readonly suppliers: SupplierRepository,
    private readonly numbers: InvoiceNumberHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DraftSupplierInvoiceCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.supplier-invoice.draft",
        subject: intentSubject("folie-shop-supplier-invoice", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.draft(command.payload, seal),
    );
  }

  private draft(
    payload: DraftSupplierInvoicePayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const now = this.clock.now();
    return this.uow.run(async () => {
      const supplier = await requireSupplier(this.suppliers, payload.supplierId);
      const invoice = SupplierInvoice.draft({
        ...payload,
        id: this.ids.next(),
        supplier,
        today: instantToLocal(now).day,
        draftedAt: now,
      });
      await assertNumberFree(this.numbers, invoice);
      await saveInvoice(
        { invoices: this.invoices, journal: this.journal },
        invoice,
        SUPPLIER_INVOICE_FACTS.drafted,
        {
          supplierId: supplier.id,
          supplier: supplier.name,
          issuedOn: invoice.issuedOn,
          currencyCode: invoice.currencyCode,
        },
      );
      await seal(invoice.id);
      return invoice.id;
    });
  }
}
