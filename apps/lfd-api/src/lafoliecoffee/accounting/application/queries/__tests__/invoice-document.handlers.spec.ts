import { Buffer } from "node:buffer";

import { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  BUYER,
  issueInput,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  InvoiceCompanyNotFoundError,
  InvoiceNotFoundError,
  InvoiceRoleRequiredError,
} from "../../../domain/errors/invoice-access-errors.js";
import { InvoiceDocumentNotRenderedError } from "../../../../../invoicing/channels/documents/index.js";
import { InvoiceNumber } from "../../../../../invoicing/channels/body/index.js";
import { sha256Hex } from "../../../../../invoicing/channels/documents/index.js";
import {
  FixedRoles,
  MemoryCompanyInvoices,
  MemoryKeptStore,
} from "../../services/__tests__/issued-invoice-doubles.js";
import { GetMyCompanyInvoiceDocumentHandler } from "../get-my-company-invoice-document.handler.js";
import { GetMyCompanyInvoiceDocumentQuery } from "../issued-invoice-queries.js";

/**
 * Lire le PDF rangé d'une pièce (E3b) : le mur client d'E6, un 404 nommé tant
 * que le rendu n'est pas fait, et l'empreinte vérifiée avant de servir.
 */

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
const roles = new FixedRoles(
  new Map([
    ["u_compta:c_port", "billing"],
    ["u_orders:c_port", "orders"],
  ] as const),
);

function harness() {
  const store = new MemoryKeptStore();
  store.objects.set(KEY, { bytes: PDF, contentType: "application/pdf" });
  return {
    store,
    client: new GetMyCompanyInvoiceDocumentHandler(
      roles,
      new MemoryCompanyInvoices([rendered(), PENDING, OTHER_PAYER]),
      store,
    ),
  };
}

describe("le PDF d'une pièce, côté client (E3b)", () => {
  it("le rôle facturation reçoit le PDF rangé, sous le nom de la pièce", async () => {
    const document = await harness().client.execute(
      new GetMyCompanyInvoiceDocumentQuery("u_compta", "c_port", "inv_1"),
    );

    expect(document.fileName).toBe("FA-LFD-2026-000001.pdf");
    expect(document.bytes.equals(PDF)).toBe(true);
  });

  it("le mur d'E6 : non-membre 404, autre rôle 403, pièce d'une autre société 404", async () => {
    const { client } = harness();

    await expect(
      client.execute(new GetMyCompanyInvoiceDocumentQuery("u_stranger", "c_port", "inv_1")),
    ).rejects.toBeInstanceOf(InvoiceCompanyNotFoundError);
    await expect(
      client.execute(new GetMyCompanyInvoiceDocumentQuery("u_orders", "c_port", "inv_1")),
    ).rejects.toBeInstanceOf(InvoiceRoleRequiredError);
    await expect(
      client.execute(new GetMyCompanyInvoiceDocumentQuery("u_compta", "c_port", "inv_3")),
    ).rejects.toBeInstanceOf(InvoiceNotFoundError);
  });

  it("une pièce pas encore rendue : un 404 qui le dit", async () => {
    await expect(
      harness().client.execute(new GetMyCompanyInvoiceDocumentQuery("u_compta", "c_port", "inv_2")),
    ).rejects.toBeInstanceOf(InvoiceDocumentNotRenderedError);
  });
});
