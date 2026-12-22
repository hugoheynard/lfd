import { drawnUnicodeText } from "../../../../channels/__tests__/pdf-objects.js";
import {
  LINES,
  breakdownOf,
  issueInput,
} from "../../../../invoice/domain/entities/__tests__/invoice-fixtures.js";
import { Invoice } from "../../../../invoice/domain/entities/invoice.js";
import { BANK_CARD } from "../../../../invoice/domain/entities/invoice.types.js";
import { facturXArithmeticViolations } from "../facturx-arithmetic.js";
import { centsAmount } from "../facturx-format.js";
import { CARD_LINK_TEXT } from "../facturx-mentions.js";
import { renderFacturXml } from "../facturx-xml.js";
import { renderInvoicePdf } from "../invoice-pdf.js";
import { TEST_FONTS } from "./invoice-fonts-fixture.js";

/**
 * **La facture à payer par carte sur la pièce** (plan
 * `plan-facture-payee-par-lien.md`, § 4.1) : le code 48 sans BG-18 (le numéro
 * masqué n'est pas connu à l'émission), sans déjà payé, BT-115 = le TTC ; le
 * PDF dit où payer, sans imprimer le lien.
 */

const TTC = breakdownOf(LINES).totalCents;
const INVOICE = Invoice.issue(issueInput({ paymentMeans: { code: BANK_CARD }, prepayment: null }));

describe("renderFacturXml — la facture à payer par carte", () => {
  const xml = renderFacturXml(INVOICE);

  it("écrit le code 48 seul, sans carte (BG-18) ni compte à créditer", () => {
    expect(xml).toContain(
      "<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>48</ram:TypeCode></ram:SpecifiedTradeSettlementPaymentMeans>",
    );
    expect(xml).not.toContain("ApplicableTradeSettlementFinancialCard");
    expect(xml).not.toContain("PayeePartyCreditorFinancialAccount");
    expect(xml).not.toContain("DirectDebitMandateID");
  });

  it("n'écrit aucun déjà payé, et un reste dû égal au TTC", () => {
    expect(xml).not.toContain("TotalPrepaidAmount");
    expect(xml).toContain(`<ram:DuePayableAmount>${centsAmount(TTC)}</ram:DuePayableAmount>`);
    expect(xml).not.toContain("Facture acquittée");
  });

  it("tombe juste (BR-CO-16)", () => {
    expect(facturXArithmeticViolations(xml)).toEqual([]);
  });
});

describe("renderInvoicePdf — la facture à payer par carte", () => {
  it("dit le règlement par le lien, sans l'imprimer ni se dire acquittée", async () => {
    const pdf = await renderInvoicePdf({
      invoice: INVOICE,
      xml: renderFacturXml(INVOICE),
      fonts: TEST_FONTS,
      logo: null,
    });
    const printed = drawnUnicodeText(pdf).replace(/\s+/gu, " ");

    expect(printed).toContain("Règlement");
    expect(printed).toContain(CARD_LINK_TEXT);
    expect(printed).not.toContain("/payer/");
    expect(printed).not.toContain("acquittée");
    expect(printed).not.toContain("Prélèvement SEPA");
  });
});
