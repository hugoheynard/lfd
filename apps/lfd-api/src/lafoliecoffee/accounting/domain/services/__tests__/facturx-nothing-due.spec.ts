import {
  Invoice,
  nothingDueOverrides,
  TEST_FONTS,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { drawnUnicodeText } from "../../../../../invoicing/channels/__tests__/pdf-objects.js";
import {
  renderFacturXml,
  renderInvoicePdf,
} from "../../../../../invoicing/channels/documents/index.js";
import { schematronFailures, SCHEMATRON_COMPILE_TIMEOUT_MS } from "./en16931-schematron.js";
import {
  brFrFailures,
  compileFrenchSchematrons,
  facturXFailures,
  refusals,
  warnings,
  xsdErrors,
} from "./facturx-fr-validation.js";
import { realisticInput } from "./facturx-sample-input.js";

/**
 * **La facture rien à payer, rendue** (plan des commandes à zéro, § 2.4) : le
 * XML n'écrit ni moyen (BG-16), ni IBAN, ni RUM, ni échéance (BT-9), dit
 * « rien à régler » en BT-20 et un net à payer nul ; il passe les mêmes
 * validateurs que les pièces témoins (Schematron EN 16931, XSD et
 * Schematron Factur-X, BR-FR), avec les mêmes manques de donnée connus. Le
 * PDF imprime la même phrase. Les dates ne sont comparées qu'entre elles.
 */

/** Les manques de donnée de TOUTE pièce émise (`facturx-fr-conformance.spec.ts`). */
const KNOWN_BR_FR_GAPS = ["BR-FR-12_BT-49", "BR-FR-13_BT-34"];
/** L'avertissement de livraison vide, commun aux pièces témoins. */
const EMPTY_DELIVERY_WARNING = "PEPPOL-EN16931-R008";

const NOTHING_DUE_TEXT = "Net à payer : 0,00 € — rien à régler.";

function nothingDue(): Invoice {
  return Invoice.issue(realisticInput(nothingDueOverrides()));
}

beforeAll(() => {
  compileFrenchSchematrons();
}, SCHEMATRON_COMPILE_TIMEOUT_MS * 2);

describe("Factur-X d'une facture rien à payer", () => {
  const xml = renderFacturXml(nothingDue());

  it("n'écrit ni moyen, ni IBAN, ni RUM, ni ICS, ni échéance", () => {
    for (const absent of [
      "SpecifiedTradeSettlementPaymentMeans",
      "IBANID",
      "DirectDebitMandateID",
      "CreditorReferenceID",
      "DueDateDateTime",
      "PaymentReference",
    ]) {
      expect(xml).not.toContain(absent);
    }
  });

  it("dit « rien à régler » en BT-20, et un net à payer nul", () => {
    expect(xml).toContain(NOTHING_DUE_TEXT);
    expect(xml).toContain("<ram:GrandTotalAmount>0.00</ram:GrandTotalAmount>");
    expect(xml).toContain("<ram:DuePayableAmount>0.00</ram:DuePayableAmount>");
    expect(xml).toContain("<ram:TypeCode>380</ram:TypeCode>");
  });

  it("Schematron EN 16931 : aucune règle enfreinte, ni fatale ni avertissement", () => {
    expect(schematronFailures(xml)).toEqual([]);
  });

  it("XSD Factur-X 1.09.2 : valide contre le schéma", async () => {
    expect(await xsdErrors(xml)).toEqual([]);
  });

  it("Schematron Factur-X : aucun refus ; seul l'avertissement de livraison vide", () => {
    const failures = facturXFailures(xml);
    expect(refusals(failures)).toEqual([]);
    expect(warnings(failures).filter((id) => id !== EMPTY_DELIVERY_WARNING)).toEqual([]);
  });

  it("BR-FR : seuls les manques de donnée connus de toute pièce", () => {
    const failures = brFrFailures(xml);
    expect(refusals(failures)).toEqual(KNOWN_BR_FR_GAPS);
    expect(warnings(failures)).toEqual([]);
  });
});

describe("PDF d'une facture rien à payer", () => {
  it("imprime « Net à payer : 0,00 € — rien à régler », sans date d'échéance ni virement", async () => {
    const invoice = nothingDue();
    const printed = drawnUnicodeText(
      await renderInvoicePdf({
        invoice,
        xml: renderFacturXml(invoice),
        fonts: TEST_FONTS,
        logo: null,
      }),
    );

    expect(printed).toContain(NOTHING_DUE_TEXT);
    expect(printed).not.toContain("Date d'échéance");
    expect(printed).not.toContain("Prélèvement SEPA");
    // L'annexe donne le RIB pour information ; la facture elle-même n'en dit rien.
    const [body = ""] = printed.split("Annexe — Coordonnées bancaires");
    expect(body).not.toContain("IBAN");
    expect(printed).toContain("elle ne change pas le mode de règlement");
  });
});
