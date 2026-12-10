import {
  breakdownOf,
  Invoice,
  issuedInvoice,
  issueInput,
  line,
} from "../../../channels/__tests__/invoicing-fixtures.js";
import { InvoiceNumber } from "../../../channels/body/index.js";
import { InvalidIssuingApplicationError } from "../../domain/errors/invoice-errors.js";
import { invoiceOfRecord } from "../invoice-records.js";
import { toInvoiceCreate } from "../invoice.mapper.js";
import { recordOf } from "./invoice-rows.js";

/**
 * L'application émettrice (`plan-application-emettrice.md`, § 2) : la demande
 * la pose, la ligne l'écrit, le canal la rend, et l'avoir hérite de celle de
 * la facture qu'il corrige — la demande d'avoir ne la porte pas.
 */
describe("l'application émettrice d'une pièce", () => {
  it("s'écrit sur la ligne telle que la demande l'a posée", () => {
    expect(toInvoiceCreate(issuedInvoice()).issuingApplication).toBe("lafoliecoffee");
  });

  it("refuse une application mal formée, avant toute écriture", () => {
    expect(() => Invoice.issue(issueInput({ issuingApplication: "La Folie" }))).toThrow(
      InvalidIssuingApplicationError,
    );
  });

  it("un avoir émis sur une facture RELUE par le canal porte son application", async () => {
    const corrected = await invoiceOfRecord(
      recordOf(Invoice.issue(issueInput({ issuingApplication: "shop-2" }))),
    );
    if (corrected === null) {
      throw new TypeError("La facture relue par le canal doit se rebâtir.");
    }
    const lines = [line("PAIN", 5.5, 400)];

    const note = Invoice.creditNote({
      id: "cn_1",
      number: InvoiceNumber.compose("LFD", 2026, 2),
      issuedOn: "2026-10-03",
      corrected,
      priorCreditNotes: [],
      orders: [],
      lines,
      vat: breakdownOf(lines),
    });

    expect(corrected.toState().issuingApplication).toBe("shop-2");
    expect(note.toState().issuingApplication).toBe("shop-2");
    expect(toInvoiceCreate(note).issuingApplication).toBe("shop-2");
  });
});
