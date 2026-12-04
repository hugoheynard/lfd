import { Invoice } from "../../../invoice/domain/entities/invoice.js";
import { facturXArithmeticViolations } from "../../domain/services/facturx-arithmetic.js";
import { renderFacturXml } from "../../domain/services/facturx-xml.js";
import { renderInvoicePdf } from "../../domain/services/invoice-pdf.js";
import { provePdf, sha256Of } from "../../../invoice/legacy-v1/conversion/pdf-proof.js";
import { DiskInvoiceFontSource } from "../disk-invoice-font-source.js";
import { toInvoiceState } from "../../../invoice/infrastructure/invoice.mapper.js";
import { invoiceV2FixtureCases } from "./invoice-v2-fixture.js";

/**
 * **Le format v2 est figé par sa fixture** (`le-bloc-invoicing.md`, § 9.1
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
    "%s se lit en v2 et se rend au même contenu",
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
      // Le contenu, pas les octets : la compression varie d'un zlib à l'autre
      // (le poste et la CI), alors que pages, XML et images restent les mêmes.
      // L'égalité à l'octet entre deux images se prouve sur une même machine
      // (`pnpm tool invoicing:compare`).
      expect(provePdf(fixture.pdf, sha256Of(fixture.pdf), pdf)).toMatchObject({
        proven: true,
        differingImages: 0,
      });
    },
  );
});
