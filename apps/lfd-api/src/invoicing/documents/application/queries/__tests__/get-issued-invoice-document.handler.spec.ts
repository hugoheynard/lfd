import { Buffer } from "node:buffer";

import { BUYER, Invoice, issueInput } from "../../../../channels/__tests__/invoicing-fixtures.js";
import { MemoryKeptStore } from "../../../../channels/__tests__/invoice-reader-doubles.js";
import { MemoryInvoiceReader } from "../../../../invoice/domain/ports/__tests__/memory-invoice-reader.js";
import { InvoiceNotFoundError as PieceNotFoundError } from "../../../../invoice/domain/errors/invoice-not-found.error.js";
import { InvoiceNumber } from "../../../../numbering/domain/value-objects/invoice-number.js";
import { sha256Hex } from "../../invoice-document-support.js";
import {
  InvoiceDocumentNotRenderedError,
  InvoiceDocumentTamperedError,
} from "../../../domain/errors/invoice-document-errors.js";
import { GetIssuedInvoiceDocumentHandler } from "../get-issued-invoice-document.handler.js";
import { GetIssuedInvoiceDocumentQuery } from "../get-issued-invoice-document.query.js";

const PDF = Buffer.from("%PDF-1.7 pièce rangée");
const KEY = "invoices/le_1/FA-LFD-2026-000001.pdf";

function rendered(): Invoice {
  const invoice = Invoice.issue(issueInput());
  invoice.attachDocument(KEY, sha256Hex(PDF));
  return invoice;
}

const PENDING = Invoice.issue(
  issueInput({ id: "inv_2", number: InvoiceNumber.compose("LFD", 2026, 2) }),
);
const OTHER_PAYER = Invoice.issue(
  issueInput({
    id: "inv_3",
    number: InvoiceNumber.compose("LFD", 2026, 3),
    buyer: { ...BUYER, companyId: "c_other", name: "Autre" },
  }),
);

function harness() {
  const store = new MemoryKeptStore();
  store.objects.set(KEY, { bytes: PDF, contentType: "application/pdf" });
  const invoices = new MemoryInvoiceReader([rendered(), PENDING, OTHER_PAYER]);
  return { store, admin: new GetIssuedInvoiceDocumentHandler(invoices, store) };
}

describe("le PDF d'une pièce, depuis la comptabilité (E3b)", () => {
  it("sert n'importe quelle pièce rendue ; 404 pour une absente ou une pas encore rendue", async () => {
    const { admin } = harness();

    expect(
      (await admin.execute(new GetIssuedInvoiceDocumentQuery("inv_1"))).bytes.equals(PDF),
    ).toBe(true);
    await expect(
      admin.execute(new GetIssuedInvoiceDocumentQuery("absente")),
    ).rejects.toBeInstanceOf(PieceNotFoundError);
    await expect(admin.execute(new GetIssuedInvoiceDocumentQuery("inv_2"))).rejects.toBeInstanceOf(
      InvoiceDocumentNotRenderedError,
    );
  });

  it("un objet altéré dans le seau n'est pas servi sous le nom de la pièce", async () => {
    const h = harness();
    h.store.objects.set(KEY, {
      bytes: Buffer.from("%PDF- falsifié"),
      contentType: "application/pdf",
    });

    await expect(
      h.admin.execute(new GetIssuedInvoiceDocumentQuery("inv_1")),
    ).rejects.toBeInstanceOf(InvoiceDocumentTamperedError);
  });
});
