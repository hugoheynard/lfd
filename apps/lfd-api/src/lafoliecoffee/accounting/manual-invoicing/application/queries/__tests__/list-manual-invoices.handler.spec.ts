import {
  SelectedInvoiceHeaders,
  type InvoiceHeader,
  type InvoiceHeaderSelection,
} from "../../../../../../invoicing/channels/readings/index.js";
import { BTOB_SALES_ACTIVITY_ID } from "../../../domain/entities/accounting-activity.js";
import {
  ManualInvoicePieces,
  type ManualInvoicePiece,
} from "../../../domain/ports/manual-invoice-activities.js";
import {
  REF_ENTITY,
  referenceWorld,
} from "../../commands/__tests__/manual-invoicing-reference-doubles.js";
import { ListManualInvoicesHandler } from "../list-manual-invoices.handler.js";
import { ListManualInvoicesQuery } from "../list-manual-invoices.query.js";

const BUYER = {
  companyId: "oob_1",
  name: "Jeanne Martin",
  legalForm: "",
  siret: "",
  siren: "",
  vatNumber: "",
  billingAddressLines: ["3 rue des Lilas"],
};

function header(id: string, overrides: Partial<InvoiceHeader>): InvoiceHeader {
  return {
    id,
    number: `FA-${id}`,
    type: "380",
    legalEntityId: REF_ENTITY,
    issuingApplication: "lafoliecoffee",
    buyerKind: "one_off_person",
    payerCompanyId: "oob_1",
    issuedOn: new Date("2026-12-01T00:00:00.000Z"),
    dueOn: new Date("2026-12-31T00:00:00.000Z"),
    totalHtCents: 10_000,
    totalVatCents: 2_000,
    totalTtcCents: 12_000,
    prepaidCents: null,
    roundingCents: 0,
    paidOn: null,
    correctsInvoiceId: null,
    creditNoteCount: 0,
    buyer: BUYER,
    paymentMeans: null,
    nothingDue: false,
    budgetCommitmentNumber: null,
    budgetCommitmentServiceCode: null,
    documentKey: null,
    ...overrides,
  };
}

const INVOICE = header("inv_1", {});
const CREDIT = header("cn_1", { type: "381", correctsInvoiceId: "inv_1", totalTtcCents: 2_000 });

/** Le bloc, joué sur deux têtes : il applique la sorte et les avoirs demandés. */
class Headers extends SelectedInvoiceHeaders {
  readonly selections: InvoiceHeaderSelection[] = [];
  select(selection: InvoiceHeaderSelection): Promise<readonly InvoiceHeader[]> {
    this.selections.push(selection);
    return Promise.resolve(
      [INVOICE, CREDIT].filter(
        (piece) =>
          selection.amongIds.includes(piece.id) &&
          piece.type === selection.type &&
          (selection.correcting === undefined ||
            selection.correcting.includes(piece.correctsInvoiceId ?? "")),
      ),
    );
  }
}

class Pieces extends ManualInvoicePieces {
  pieces(): Promise<readonly ManualInvoicePiece[]> {
    return Promise.resolve([
      { invoiceId: "inv_1", activityId: BTOB_SALES_ACTIVITY_ID },
      { invoiceId: "cn_1", activityId: BTOB_SALES_ACTIVITY_ID },
    ]);
  }
}

describe("la liste des factures libres", () => {
  it("rend chaque facture avec son activité, ses avoirs et le reste avoirable", async () => {
    const world = referenceWorld();
    const headers = new Headers();
    const handler = new ListManualInvoicesHandler(
      new Pieces(),
      headers,
      world.activitiesReading,
      world.entities,
    );

    const view = await handler.execute(
      new ListManualInvoicesQuery({ legalEntityId: REF_ENTITY, from: "2026-12-01" }),
    );

    expect(view.invoices).toEqual([
      expect.objectContaining({
        id: "inv_1",
        buyerName: "Jeanne Martin",
        buyerKind: "one_off_person",
        legalEntity: { id: REF_ENTITY, name: "La Folie Douce SAS" },
        activity: { id: BTOB_SALES_ACTIVITY_ID, name: "BTOB - ventes PF" },
        creditNotes: [expect.objectContaining({ id: "cn_1", totalTtcCents: 2_000 })],
        remainingCreditableCents: 10_000,
      }),
    ]);
    expect(headers.selections[0]).toMatchObject({
      type: "380",
      legalEntityId: REF_ENTITY,
      issuedFrom: "2026-12-01",
    });
  });
});
