import { Invoice } from "../../../invoice/domain/entities/invoice.js";
import { facturXArithmeticViolations } from "../../domain/services/facturx-arithmetic.js";
import { renderFacturXml } from "../../domain/services/facturx-xml.js";
import { renderInvoicePdf } from "../../domain/services/invoice-pdf.js";
import { DiskInvoiceFontSource } from "../disk-invoice-font-source.js";
import { toInvoiceState } from "../../../invoice/infrastructure/invoice.mapper.js";
import { invoiceV2FixtureCases } from "./invoice-v2-fixture.js";

/**
 * **Le format v2 est figé par sa fixture** (`plan-bloc-invoicing.md`, § 9
 * B4a, § 10) : chaque corps v2 se lit par le mapper — strictement, une clé
 * de plus serait refusée — et se rend en un PDF identique à l'octet à celui
 * qu'il a rendu le jour où il a été figé. Un rendu de pièce v2 qui change
 * fait rougir ce test : c'est un nouveau format, pas une retouche.
 */
const EXPECTED_CASES = [
  "card-paid",
  "credit-note",
  "free-delivery-without-label",
  "monthly-direct-debit-several-notes",
  "notes-over-two-pages",
  "price-and-basket-discounts",
  "public-payer-commitment-transfer",
  "substitution",
];

const cases = invoiceV2FixtureCases();

describe("la fixture du format v2", () => {
  it("porte un corps par cas du jeu de la comparaison (§ 9.1)", () => {
    expect(cases.map((one) => one.name)).toEqual(EXPECTED_CASES);
  });

  it.each(cases.map((one) => [one.name, one] as const))(
    "%s se lit en v2 et se rend à l'octet",
    async (_name, fixture) => {
      const state = toInvoiceState(fixture.row);
      expect(state.bodyVersion).toBe(2);
      const invoice = Invoice.restore(state);
      const xml = renderFacturXml(invoice);
      expect(facturXArithmeticViolations(xml)).toEqual([]);
      const pdf = await renderInvoicePdf({
        invoice,
        xml,
        fonts: await new DiskInvoiceFontSource().load(),
        logo: null,
      });
      expect(pdf.equals(fixture.pdf)).toBe(true);
    },
  );
});
