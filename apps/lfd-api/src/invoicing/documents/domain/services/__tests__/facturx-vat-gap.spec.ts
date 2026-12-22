import { facturXArithmeticViolations } from "../facturx-arithmetic.js";
import { admittedVatGapCents } from "../facturx-vat-gap.js";

const INVOICE = "380";
const CREDIT_NOTE = "381";
const ORDER = { reference: "ORD-1", receivedOn: null };

/** Le strict nécessaire d'un règlement à un taux : 100,00 € à 20 %, et sa TVA. */
function xmlWithVat(vat: string): string {
  const total = (100 + Number(vat)).toFixed(2);
  const amount = (tag: string, value: string): string => `<ram:${tag}>${value}</ram:${tag}>`;
  return [
    "<ram:IncludedSupplyChainTradeLineItem>",
    amount("RateApplicablePercent", "20.00"),
    amount("LineTotalAmount", "100.00"),
    "</ram:IncludedSupplyChainTradeLineItem>",
    "<ram:ApplicableHeaderTradeSettlement><ram:ApplicableTradeTax>",
    amount("CalculatedAmount", vat),
    amount("BasisAmount", "100.00"),
    amount("RateApplicablePercent", "20.00"),
    "</ram:ApplicableTradeTax><ram:SpecifiedTradeSettlementHeaderMonetarySummation>",
    amount("LineTotalAmount", "100.00"),
    amount("ChargeTotalAmount", "0.00"),
    amount("AllowanceTotalAmount", "0.00"),
    amount("TaxBasisTotalAmount", "100.00"),
    amount("TaxTotalAmount", vat),
    amount("GrandTotalAmount", total),
    amount("DuePayableAmount", total),
    "</ram:SpecifiedTradeSettlementHeaderMonetarySummation></ram:ApplicableHeaderTradeSettlement>",
  ].join("");
}

describe("admittedVatGapCents", () => {
  it("un centime et demi par bon remis, pour un particulier qui a sa commande", () => {
    const person = (deliveryNoteNumbers?: readonly string[]) =>
      admittedVatGapCents({
        type: INVOICE,
        buyerKind: "one_off_person",
        orders: [
          { ...ORDER, ...(deliveryNoteNumbers === undefined ? {} : { deliveryNoteNumbers }) },
        ],
      });
    expect(person(["BL-1"])).toBe(1.5);
    expect(person(["BL-1", "BL-2"])).toBe(3);
    // Une commande sans bon numéroté compte pour un.
    expect(person()).toBe(1.5);
    expect(person([])).toBe(1.5);
  });

  it("rien pour une société, ni pour la facture libre d'un particulier", () => {
    expect(
      admittedVatGapCents({ type: INVOICE, buyerKind: "company", orders: [ORDER] }),
    ).toBeUndefined();
    expect(
      admittedVatGapCents({ type: INVOICE, buyerKind: "one_off_business", orders: [ORDER] }),
    ).toBeUndefined();
    expect(
      admittedVatGapCents({ type: INVOICE, buyerKind: "one_off_person", orders: [] }),
    ).toBeUndefined();
  });

  it("un centime pour l'avoir de tout acheteur, et un par avoir antérieur", () => {
    const company = { type: CREDIT_NOTE, buyerKind: "company", orders: [ORDER] } as const;
    expect(admittedVatGapCents(company)).toBe(1);
    expect(admittedVatGapCents({ ...company, orders: [] }, 2)).toBe(3);
  });

  it("compte l'arrondi que chaque avoir antérieur a pu laisser", () => {
    expect(
      admittedVatGapCents({ type: INVOICE, buyerKind: "one_off_person", orders: [ORDER] }, 2),
    ).toBe(3.5);
  });
});

describe("facturXArithmeticViolations — l'écart admis", () => {
  it("strict sans borne : un centime d'écart est refusé", () => {
    expect(facturXArithmeticViolations(xmlWithVat("20.00"))).toEqual([]);
    expect(facturXArithmeticViolations(xmlWithVat("20.01"))).toHaveLength(1);
  });

  it("une borne admet l'écart qui lui est inférieur, jamais celui qui l'atteint", () => {
    expect(facturXArithmeticViolations(xmlWithVat("20.01"), 1.5)).toEqual([]);
    expect(facturXArithmeticViolations(xmlWithVat("19.99"), 1.5)).toEqual([]);
    expect(facturXArithmeticViolations(xmlWithVat("20.02"), 1.5)).toHaveLength(1);
    expect(facturXArithmeticViolations(xmlWithVat("20.02"), 3)).toEqual([]);
    expect(facturXArithmeticViolations(xmlWithVat("20.03"), 3)).toHaveLength(1);
  });
});
