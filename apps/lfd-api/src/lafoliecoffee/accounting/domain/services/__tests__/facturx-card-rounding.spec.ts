import {
  breakdownOf,
  Invoice,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { BANK_CARD } from "../../../../../invoicing/channels/body/index.js";
import {
  facturXArithmeticViolations,
  renderFacturXml,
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
import { billedLine, realisticInput } from "./facturx-sample-input.js";

/**
 * **La facture carte regroupée avec un arrondi (BT-114)**
 * (`plan-facture-carte-regroupee.md`, § 8.12) : trois commandes de 4,40 € HT
 * à 5,5 %, chacune payée 4,64 € (24 c de TVA) ; la facture calcule 73 c de
 * TVA sur 13,20 € — 13,93 € TTC pour 13,92 € encaissés, d'où un arrondi de
 * −1 c et un net à payer nul. Elle passe les mêmes validateurs que les
 * pièces témoins. Les dates ne sont comparées qu'entre elles.
 */

/** Les manques de donnée de TOUTE pièce émise (`facturx-fr-conformance.spec.ts`). */
const KNOWN_BR_FR_GAPS = ["BR-FR-12_BT-49", "BR-FR-13_BT-34"];
/** L'avertissement de livraison vide, commun aux pièces témoins. */
const EMPTY_DELIVERY_WARNING = "PEPPOL-EN16931-R008";

const LINES = ["ORD-001", "ORD-002", "ORD-003"].map((reference) =>
  billedLine(`VIE-002-${reference}`, 5.5, 440, 2),
);
const PAID_CENTS = 3 * 464;

function grouped(): Invoice {
  const vat = breakdownOf(LINES);
  return Invoice.issue(
    realisticInput({
      id: "inv_grouped",
      orders: [
        { reference: "ORD-001", receivedOn: "2026-09-21" },
        { reference: "ORD-002", receivedOn: "2026-09-22" },
        { reference: "ORD-003", receivedOn: "2026-09-23" },
      ],
      lines: LINES,
      vat,
      dueOn: "2026-09-30",
      paymentMeans: { code: BANK_CARD },
      prepayment: {
        amountCents: PAID_CENTS,
        paidOn: "2026-09-23",
        roundingCents: PAID_CENTS - vat.totalCents,
      },
    }),
  );
}

beforeAll(() => {
  compileFrenchSchematrons();
}, SCHEMATRON_COMPILE_TIMEOUT_MS * 2);

describe("Factur-X d'une facture carte regroupée arrondie", () => {
  const invoice = grouped();
  const xml = renderFacturXml(invoice);

  it("la TVA du total s'écarte d'un centime : arrondi −0,01, rien à payer", () => {
    expect(invoice.toState().vat.totalCents).toBe(PAID_CENTS + 1);
    expect(xml).toContain("<ram:RoundingAmount>-0.01</ram:RoundingAmount>");
    expect(xml).toContain("<ram:DuePayableAmount>0.00</ram:DuePayableAmount>");
    expect(facturXArithmeticViolations(xml)).toEqual([]);
  });

  it("Schematron EN 16931 : aucune règle enfreinte", () => {
    expect(schematronFailures(xml)).toEqual([]);
  });

  it("XSD Factur-X : valide contre le schéma", async () => {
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
