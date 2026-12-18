import { InvoiceHeaders } from "../../../../invoicing/channels/readings/invoice-headers.js";
import type { InvoiceHeader } from "../../../../invoicing/channels/readings/invoice-record.js";
import { UnreadableInvoiceError } from "../../../../invoicing/channels/body/index.js";
import { invoiceHeaderLookup } from "../invoice-header-lookup.js";

/** Les têtes connues ; garde les lots demandés. */
class KnownHeaders extends InvoiceHeaders {
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly known: readonly InvoiceHeader[]) {
    super();
  }

  byIds(invoiceIds: readonly string[]): Promise<readonly InvoiceHeader[]> {
    this.asked.push(invoiceIds);
    return Promise.resolve(this.known.filter((header) => invoiceIds.includes(header.id)));
  }
}

function header(id: string, number: string): InvoiceHeader {
  return {
    id,
    number,
    type: "380",
    legalEntityId: "le_1",
    issuingApplication: "lafoliecoffee",
    buyerKind: "company",
    payerCompanyId: "co_1",
    issuedOn: new Date("2026-01-15T00:00:00.000Z"),
    dueOn: null,
    totalHtCents: 0,
    totalVatCents: 0,
    totalTtcCents: 0,
    prepaidCents: null,
    roundingCents: 0,
    paidOn: null,
    correctsInvoiceId: null,
    creditNoteCount: 0,
    buyer: null,
    paymentMeans: null,
    nothingDue: false,
    budgetCommitmentNumber: null,
    budgetCommitmentServiceCode: null,
    documentKey: null,
  };
}

describe("invoiceHeaderLookup", () => {
  it("lit les têtes en un seul lot et les rend par identifiant", async () => {
    const headers = new KnownHeaders([header("a", "FA-1"), header("b", "FA-2")]);

    const of = await invoiceHeaderLookup(headers, ["a", "b"]);

    expect(of("b").number).toBe("FA-2");
    expect(of("a").number).toBe("FA-1");
    expect(headers.asked).toEqual([["a", "b"]]);
  });

  it("refuse une pièce citée introuvable plutôt que d'inventer un numéro", async () => {
    const of = await invoiceHeaderLookup(new KnownHeaders([]), ["perdue"]);

    expect(() => of("perdue")).toThrow(UnreadableInvoiceError);
  });
});
