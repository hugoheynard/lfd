import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { Invoice } from "../../../invoice/domain/entities/invoice.js";
import { toInvoiceCreate, toInvoiceState } from "../../../invoice/infrastructure/invoice.mapper.js";
import { standaloneInput } from "../../../invoice/domain/entities/__tests__/invoice-standalone-fixtures.js";
import { facturXArithmeticViolations } from "../../domain/services/facturx-arithmetic.js";
import { renderFacturXml } from "../../domain/services/facturx-xml.js";
import { renderInvoicePdf } from "../../domain/services/invoice-pdf.js";
import { DiskInvoiceFontSource } from "../disk-invoice-font-source.js";
import { invoiceDocumentLinesOf } from "../invoice-document-json.js";
import { invoiceDocumentBodyV3Of } from "../invoice-document-json-v3.js";
import { fixtureCasesIn } from "./invoice-v2-fixture.js";
import { provePdf, sha256Of } from "./pdf-proof.js";

/**
 * **Le format v3 est figé par sa fixture** (`plan-facture-libre.md`, § 2.9),
 * comme le v2 par la sienne : le corps de la facture sans bon — groupes
 * titrés et sous-totaux, une ligne qui porte à la fois le rabais BT-147 et la
 * remise BG-27, une remise et un frais de document motivés — se lit par le
 * mapper, strictement, et se rend au même contenu que le jour où il a été
 * figé. Un rendu v3 qui change fait rougir ce test.
 */
const INVOICE_V3_FIXTURE_DIRECTORY = join(
  dirname(fileURLToPath(import.meta.url)),
  "fixtures",
  "invoice-v3",
);

const cases = fixtureCasesIn(INVOICE_V3_FIXTURE_DIRECTORY);

describe("la fixture du format v3", () => {
  it("porte la facture sans bon des specs", () => {
    expect(cases.map((one) => one.name)).toEqual(["standalone-groups-and-discounts"]);
  });

  it.each(cases.map((one) => [one.name, one] as const))(
    "%s se lit en v3 et se rend au même contenu",
    async (_name, fixture) => {
      const state = toInvoiceState(fixture.row);
      expect(state.bodyVersion).toBe(3);
      const invoice = Invoice.restore(state);
      const xml = renderFacturXml(invoice);
      expect(facturXArithmeticViolations(xml)).toEqual([]);
      const pdf = await renderInvoicePdf({
        invoice,
        xml,
        fonts: await new DiskInvoiceFontSource().load(),
        logo: null,
      });
      expect(provePdf(fixture.pdf, sha256Of(fixture.pdf), pdf)).toMatchObject({
        proven: true,
        differingImages: 0,
      });
    },
  );

  it("est exactement ce que l'émission sans bon écrit aujourd'hui", () => {
    const [fixture] = cases;
    const written = toInvoiceCreate(Invoice.issueStandalone(standaloneInput()));

    expect(written.bodyVersion).toBe(fixture?.row.bodyVersion);
    expect(written.lines).toEqual(fixture?.row.lines);
    expect(written.vatBreakdown).toEqual(fixture?.row.vatBreakdown);
  });

  it("un corps v3 ne se lit pas comme un v2, ni une clé inconnue comme un v3", () => {
    const [fixture] = cases;
    expect(invoiceDocumentLinesOf(fixture?.row.lines)).toBeNull();
    if (fixture === undefined) {
      return;
    }
    const body = invoiceDocumentBodyV3Of(fixture.row.lines);
    expect(body).not.toBeNull();
    const tampered = { ...fixture.row, lines: { ...body, extra: 1 } };
    expect(() => toInvoiceState(tampered)).toThrow(/hors schéma v3/u);
  });
});
