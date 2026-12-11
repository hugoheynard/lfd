import {
  breakdownOf,
  Invoice,
  issuedInvoice,
  issueInput,
  line,
} from "../../../channels/__tests__/invoicing-fixtures.js";
import { InvoiceNumber } from "../../../channels/body/index.js";
import { UnreadableInvoiceError } from "../../domain/errors/invoice-errors.js";
import { standaloneInput } from "../../domain/entities/__tests__/invoice-standalone-fixtures.js";
import { invoiceOfRecord } from "../invoice-records.js";
import { toInvoiceCreate, toInvoiceState } from "../invoice.mapper.js";
import { recordOf, rowOf } from "./invoice-rows.js";

/**
 * La sorte d'acheteur (`plan-facture-libre.md`, § 2.3) : la demande la pose,
 * la ligne l'écrit, le canal la rend, et l'avoir hérite de celle de la
 * facture qu'il corrige — `payer_company_id` n'est l'id d'une société que
 * pour `company`.
 */
describe("la sorte d'acheteur d'une pièce", () => {
  it("une facture de bons s'écrit à une société", () => {
    expect(toInvoiceCreate(issuedInvoice()).buyerKind).toBe("company");
  });

  it("une facture sans bon s'écrit avec la sorte que la demande pose", () => {
    const invoice = Invoice.issueStandalone({
      ...standaloneInput(),
      buyerKind: "one_off_business",
    });

    expect(invoice.toState().buyerKind).toBe("one_off_business");
    expect(toInvoiceCreate(invoice).buyerKind).toBe("one_off_business");
  });

  it("se relit de la colonne", () => {
    const invoice = Invoice.issueStandalone({ ...standaloneInput(), buyerKind: "one_off_person" });

    expect(toInvoiceState(rowOf(invoice)).buyerKind).toBe("one_off_person");
  });

  it("une sorte inconnue en base rend la pièce illisible, jamais devinée", () => {
    const row = { ...rowOf(issuedInvoice()), buyerKind: "stranger" };

    expect(() => toInvoiceState(row)).toThrow(UnreadableInvoiceError);
  });

  it("un avoir émis sur une facture RELUE par le canal porte sa sorte", async () => {
    const corrected = await invoiceOfRecord(
      recordOf(Invoice.issue(issueInput({ buyerKind: "one_off_business" }))),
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

    expect(corrected.toState().buyerKind).toBe("one_off_business");
    expect(toInvoiceCreate(note).buyerKind).toBe("one_off_business");
  });
});
