import {
  facturXArithmeticViolations,
  renderFacturXml,
} from "../../../../../../invoicing/channels/documents/index.js";
import {
  BUYER,
  DUE_ON,
  Invoice,
  ISSUED_ON,
  issueInput,
  SELLER,
  SELLER_FACTS,
} from "../../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { ManualAmount } from "../../value-objects/manual-amount.js";
import { calculateManualInvoice } from "../manual-invoice-calculation.js";
import type { ManualInvoiceInput } from "../manual-invoice-input.js";
import { lineEntry, manualLine } from "./manual-invoice-fixtures.js";

/** Émet ce que le calcul rend, comme la demande de L4 le fera, et rend le Factur-X. */
function facturXOf(input: ManualInvoiceInput): string {
  const invoice = Invoice.issueStandalone({
    id: "inv_manual_1",
    number: issueInput().number,
    issuingApplication: "lafoliecoffee",
    buyerKind: "company",
    issuedOn: ISSUED_ON,
    dueOn: DUE_ON,
    sellerFacts: SELLER_FACTS,
    seller: SELLER,
    buyer: BUYER,
    deliveryAddressLines: null,
    paymentMeans: { code: "58" },
    prepayment: null,
    deliveryPeriod: { start: ISSUED_ON, end: ISSUED_ON },
    ...calculateManualInvoice(input),
  });
  return renderFacturXml(invoice);
}

/**
 * Le calcul tombe juste là où le bloc le rejoue : les règles EN 16931 et
 * `BT-131 = arrondi(BT-129 × BT-146) − BT-136` sur chaque ligne remisée.
 */
describe("calculateManualInvoice → Invoice.issueStandalone → Factur-X", () => {
  it("une facture à trois étages de remises, livraison et frais, sans violation", () => {
    const xml = facturXOf({
      entries: [
        {
          kind: "group",
          heading: "Viennoiseries",
          discount: ManualAmount.percent(733),
          lines: [
            manualLine("Croissant", 5.5, 150_000, 10_000, {
              discount: ManualAmount.percent(1_000),
            }),
            manualLine("Pain au chocolat", 5.5, 160_000, 4_000),
            manualLine("Beurre", 5.5, 1_234_567, 333, { unitCode: "KGM" }),
          ],
        },
        lineEntry(manualLine("Mug", 20, 900_000, 2_000, { discount: ManualAmount.amount(7_777) })),
        {
          kind: "group",
          heading: "Épicerie",
          discount: ManualAmount.amount(1),
          lines: [
            manualLine("Sel", 5.5, 100_000),
            manualLine("Poivre", 10, 100_000),
            manualLine("Huile", 20, 100_000),
          ],
        },
      ],
      documentDiscount: ManualAmount.percent(350),
      deliveryCents: 1_499,
      fees: [
        { label: "Emballage", amountCents: 333 },
        { label: "Gravure", amountCents: 1_000, vatRate: 20 },
      ],
    });

    expect(facturXArithmeticViolations(xml)).toEqual([]);
    expect(xml).toContain("<ram:Reason>Remise du groupe Viennoiseries</ram:Reason>");
  });

  it.each([1, 7, 999, 1_234, 33_333])(
    "tombe juste pour une quantité de %p millièmes",
    (quantity) => {
      const xml = facturXOf({
        entries: [
          {
            kind: "group",
            heading: "Vrac",
            discount: ManualAmount.amount(3),
            lines: [
              manualLine("Farine", 5.5, 777_777, quantity + 1_000, { unitCode: "KGM" }),
              manualLine("Café", 20, 2_345_679, quantity * 3, { unitCode: "KGM" }),
            ],
          },
        ],
        documentDiscount: ManualAmount.amount(2),
        deliveryCents: 101,
      });

      expect(facturXArithmeticViolations(xml)).toEqual([]);
    },
  );
});
