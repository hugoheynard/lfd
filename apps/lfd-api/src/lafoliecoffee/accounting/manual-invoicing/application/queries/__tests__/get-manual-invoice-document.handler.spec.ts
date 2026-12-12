import { Buffer } from "node:buffer";

import {
  MemoryInvoiceById,
  MemoryKeptStore,
} from "../../../../../../invoicing/channels/__tests__/invoice-reader-doubles.js";
import {
  Invoice,
  issueInput,
} from "../../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { sha256Hex } from "../../../../../../invoicing/channels/documents/index.js";
import { InvoiceNumber } from "../../../../../../invoicing/channels/body/index.js";
import { ManualInvoiceNotFoundError } from "../../../domain/errors/manual-invoice-issuance-errors.js";
import { ManualInvoiceActivitiesReader } from "../../../domain/ports/manual-invoice-activities.js";
import { GetManualInvoiceDocumentHandler } from "../get-manual-invoice-document.handler.js";
import { GetManualInvoiceDocumentQuery } from "../get-manual-invoice-document.query.js";

const PDF = Buffer.from("%PDF-1.7 facture libre");
const KEY = "invoices/le_1/FA-LFD-2026-000001.pdf";

/** Seule `inv_1` est inscrite à `manual_invoice` : `inv_2` est une facture de bons. */
class OneManualPiece extends ManualInvoiceActivitiesReader {
  activitiesOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(invoiceIds.filter((id) => id === "inv_1").map((id) => [id, "btob-sales-pf"])),
    );
  }
}

function handler(): GetManualInvoiceDocumentHandler {
  const manual = Invoice.issue(issueInput());
  manual.attachDocument(KEY, sha256Hex(PDF));
  const ofOrders = Invoice.issue(
    issueInput({ id: "inv_2", number: InvoiceNumber.compose("LFD", 2026, 2) }),
  );
  ofOrders.attachDocument(KEY, sha256Hex(PDF));
  const store = new MemoryKeptStore();
  store.objects.set(KEY, { bytes: PDF, contentType: "application/pdf" });
  return new GetManualInvoiceDocumentHandler(
    new OneManualPiece(),
    new MemoryInvoiceById([manual, ofOrders]),
    store,
  );
}

describe("le PDF d'une pièce libre, sous le droit des factures libres", () => {
  it("sert le PDF rangé d'une pièce inscrite à la facture libre", async () => {
    const document = await handler().execute(new GetManualInvoiceDocumentQuery("inv_1"));

    expect(document.bytes.equals(PDF)).toBe(true);
  });

  it("une facture de bons, même rendue, répond le 404 d'une pièce inconnue : ce droit ne l'ouvre pas", async () => {
    await expect(
      handler().execute(new GetManualInvoiceDocumentQuery("inv_2")),
    ).rejects.toBeInstanceOf(ManualInvoiceNotFoundError);
  });
});
