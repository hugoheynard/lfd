import { drawnUnicodeText } from "../../../../channels/__tests__/pdf-objects.js";
import {
  ISSUED_ON,
  LINES,
  breakdownOf,
  issueInput,
} from "../../../../invoice/domain/entities/__tests__/invoice-fixtures.js";
import { Invoice } from "../../../../invoice/domain/entities/invoice.js";
import { BANK_CARD } from "../../../../invoice/domain/entities/invoice.types.js";
import { facturXArithmeticViolations } from "../facturx-arithmetic.js";
import { centsAmount } from "../facturx-format.js";
import { billingFramework, renderFacturXml } from "../facturx-xml.js";
import { renderInvoicePdf } from "../invoice-pdf.js";
import { TEST_FONTS } from "./invoice-fonts-fixture.js";

/**
 * **L'arrondi (BT-114) sur la pièce** (`plan-facture-carte-regroupee.md`,
 * § 8.12) : écrit dans les totaux quand il n'est pas nul, compté par
 * BR-CO-16, imprimé avec le reste à payer.
 */

const TTC = breakdownOf(LINES).totalCents;

function roundedInvoice(roundingCents: number): Invoice {
  return Invoice.issue(
    issueInput({
      dueOn: ISSUED_ON,
      paymentMeans: { code: BANK_CARD },
      prepayment: { amountCents: TTC + roundingCents, paidOn: ISSUED_ON, roundingCents },
    }),
  );
}

describe("Factur-X — l'arrondi BT-114", () => {
  it("écrit RoundingAmount entre la TVA et le TTC, un reste dû nul, et tombe juste", () => {
    const xml = renderFacturXml(roundedInvoice(-1));

    expect(xml).toContain(
      `<ram:RoundingAmount>-0.01</ram:RoundingAmount><ram:GrandTotalAmount>${centsAmount(TTC)}</ram:GrandTotalAmount>` +
        `<ram:TotalPrepaidAmount>${centsAmount(TTC - 1)}</ram:TotalPrepaidAmount>` +
        "<ram:DuePayableAmount>0.00</ram:DuePayableAmount>",
    );
    expect(facturXArithmeticViolations(xml)).toEqual([]);
  });

  it("n'écrit rien quand l'arrondi est nul", () => {
    expect(renderFacturXml(roundedInvoice(0))).not.toContain("RoundingAmount");
  });

  it("une facture arrondie, même soldée, est un dépôt (BT-23 en 1) : BR-FR-CO-09 exige BT-113 = BT-112 en 2", () => {
    expect(billingFramework(roundedInvoice(-1).toState()).endsWith("1")).toBe(true);
    expect(billingFramework(roundedInvoice(0).toState()).endsWith("2")).toBe(true);
  });

  it("BR-CO-16 attrape un reste dû qui oublierait l'arrondi", () => {
    const xml = renderFacturXml(roundedInvoice(-1)).replace(
      "<ram:DuePayableAmount>0.00</ram:DuePayableAmount>",
      "<ram:DuePayableAmount>0.01</ram:DuePayableAmount>",
    );

    expect(facturXArithmeticViolations(xml)).toEqual([
      expect.stringMatching(/^BR-CO-16 BT-115 = BT-112 − BT-113 \+ BT-114/u),
    ]);
  });
});

describe("PDF — l'arrondi et le reste à payer", () => {
  it("imprime « Arrondi » signé et un reste à payer nul", async () => {
    const invoice = roundedInvoice(-1);
    const pdf = await renderInvoicePdf({
      invoice,
      xml: renderFacturXml(invoice),
      fonts: TEST_FONTS,
      logo: null,
    });
    const printed = drawnUnicodeText(pdf);

    expect(printed).toMatch(/Arrondi\s+−0,01\s€/u);
    expect(printed).toMatch(/Reste à payer : 0,00\s€\./u);
  });
});
