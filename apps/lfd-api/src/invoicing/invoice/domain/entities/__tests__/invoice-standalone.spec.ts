import { facturXArithmeticViolations } from "../../../../documents/domain/services/facturx-arithmetic.js";
import { renderFacturXml } from "../../../../documents/domain/services/facturx-xml.js";
import { InvoiceNumber } from "../../../../numbering/domain/value-objects/invoice-number.js";
import { InvalidInvoiceError, InvoiceTotalsMismatchError } from "../../errors/invoice-errors.js";
import { InvoiceRequestRefusedError } from "../../errors/invoice-request-refused.error.js";
import { Invoice } from "../invoice.js";
import { INVOICE_BODY_V2, INVOICE_BODY_V3 } from "../invoice.types.js";
import { breakdownOf, issueInput, LINES, documentLineOf } from "./invoice-fixtures.js";
import {
  CROISSANTS,
  DELIVERY_KEY,
  MUGS,
  PAINS_AU_CHOCOLAT,
  standaloneInput,
} from "./invoice-standalone-fixtures.js";

/**
 * **La facture sans bon** (`plan-facture-libre.md`, § 2.12) : ni BT-13, ni
 * bon de livraison, ni les deux gardes des bons — toutes les autres gardes de
 * `Invoice.issue` tiennent. Son corps est le v3 (§ 2.9).
 */
describe("Invoice.issueStandalone — une facture sans bon", () => {
  it("s'émet sans aucun bon, au corps v3, et garde groupes, remises de ligne et motifs", () => {
    const state = Invoice.issueStandalone(standaloneInput()).toState();

    expect(state.bodyVersion).toBe(INVOICE_BODY_V3);
    expect(state.type).toBe("380");
    expect(state.orders).toEqual([]);
    expect(state.lines).toEqual([CROISSANTS, PAINS_AU_CHOCOLAT, MUGS]);
    expect(state.bodyVersion === INVOICE_BODY_V3 && state.allowanceChargeReasons).toHaveLength(2);
    expect(state.deliveryAddressLines).toEqual(["Salle des fêtes", "73000 Chambéry", "France"]);
  });

  it("se relit à l'identique", () => {
    const invoice = Invoice.issueStandalone(standaloneInput());

    expect(Invoice.restore(invoice.toState()).toState()).toEqual(invoice.toState());
  });

  it("l'émission par bons reste au corps v2 et exige toujours un bon", () => {
    expect(Invoice.issue(issueInput()).toState().bodyVersion).toBe(INVOICE_BODY_V2);
    expect(() => Invoice.issue(issueInput({ orders: [] }))).toThrow(InvalidInvoiceError);
  });

  it("juge les parties comme `issue` : un acheteur absent est refusé par code", () => {
    expect(() => Invoice.issueStandalone(standaloneInput({ buyer: null }))).toThrow(
      InvoiceRequestRefusedError,
    );
  });

  it("refuse une ventilation qui ne se recompose pas", () => {
    const lines = [CROISSANTS, MUGS];

    expect(() => Invoice.issueStandalone(standaloneInput({ lines }))).toThrow(
      InvoiceTotalsMismatchError,
    );
  });

  it("refuse un numéro d'une autre année que l'émission", () => {
    expect(() =>
      Invoice.issueStandalone(standaloneInput({ number: InvoiceNumber.compose("LFD", 2025, 1) })),
    ).toThrow(/autre année/u);
  });

  it("refuse une remise de ligne en montant nulle ou sans motif", () => {
    for (const lineAllowance of [
      { amountCents: 0, reason: "Remise" },
      { amountCents: 10, reason: "  " },
    ]) {
      const lines = [{ ...CROISSANTS, lineAllowance }, PAINS_AU_CHOCOLAT, MUGS];
      expect(() => Invoice.issueStandalone(standaloneInput({ lines }))).toThrow(
        InvalidInvoiceError,
      );
    }
  });

  it("refuse un groupe rouvert plus bas : deux sous-totaux sous le même intitulé", () => {
    const lines = [CROISSANTS, MUGS, PAINS_AU_CHOCOLAT];

    expect(() => Invoice.issueStandalone(standaloneInput({ lines }))).toThrow(/rouvert plus bas/u);
  });

  it("refuse un motif qui nomme une part absente, ou un motif donné deux fois", () => {
    const absent = [{ isCharge: false, key: DELIVERY_KEY, reason: "Livraison" }];
    const twice = [
      { isCharge: true, key: DELIVERY_KEY, reason: "Livraison" },
      { isCharge: true, key: DELIVERY_KEY, reason: "Port" },
    ];
    for (const allowanceChargeReasons of [absent, twice]) {
      expect(() => Invoice.issueStandalone(standaloneInput({ allowanceChargeReasons }))).toThrow(
        InvalidInvoiceError,
      );
    }
  });

  it("un avoir sur une facture sans bon est au corps v2 et ne recopie pas les motifs", () => {
    const corrected = Invoice.issueStandalone(standaloneInput());
    const lines = LINES.map(documentLineOf);
    const note = Invoice.creditNote({
      id: "cn_free_1",
      number: InvoiceNumber.compose("LFD", 2026, 2),
      issuedOn: corrected.toState().issuedOn,
      corrected,
      priorCreditNotes: [],
      orders: [],
      lines,
      vat: breakdownOf(LINES),
    }).toState();

    expect(note.bodyVersion).toBe(INVOICE_BODY_V2);
    expect(note).not.toHaveProperty("allowanceChargeReasons");
  });
});

describe("renderFacturXml — la facture sans bon", () => {
  const xml = renderFacturXml(Invoice.issueStandalone(standaloneInput()));

  it("ne cite aucun bon (BT-13) et tombe juste", () => {
    expect(xml).not.toContain("BuyerOrderReferencedDocument");
    expect(facturXArithmeticViolations(xml)).toEqual([]);
  });

  it("écrit la remise de ligne en montant (BG-27) avec son motif, à côté du rabais BT-147", () => {
    expect(xml).toContain(
      "<ram:SpecifiedTradeAllowanceCharge><ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator><ram:ActualAmount>1.20</ram:ActualAmount><ram:Reason>Remise du groupe Viennoiseries</ram:Reason></ram:SpecifiedTradeAllowanceCharge>",
    );
    expect(xml).toContain(
      "<ram:GrossPriceProductTradePrice><ram:ChargeAmount>1.50</ram:ChargeAmount>",
    );
  });

  it("nomme la remise et le frais de document par leurs motifs (BT-97, BT-104)", () => {
    expect(xml).toContain("<ram:Reason>Remise commerciale 5 %</ram:Reason>");
    expect(xml).toContain("<ram:Reason>Livraison à la salle des fêtes</ram:Reason>");
  });

  it("n'écrit pas les groupes : trois lignes, aucun intitulé", () => {
    expect(xml.match(/<ram:IncludedSupplyChainTradeLineItem>/gu)).toHaveLength(3);
    expect(xml).not.toContain("Viennoiseries</ram:Name>");
  });

  it("refuse une ligne remisée dont le HT ne vaut pas arrondi(quantité × prix net) − remise", () => {
    const tampered = xml.replace(
      /(<ram:SpecifiedTradeAllowanceCharge>[\s\S]*?<ram:LineTotalAmount>)(\d+)\.(\d{2})/u,
      (_match, head: string, units: string, cents: string) =>
        `${head}${String(Number(units) + 1)}.${cents}`,
    );

    expect(tampered).not.toBe(xml);
    expect(
      facturXArithmeticViolations(tampered).some((violation) =>
        violation.startsWith("BT-131 ligne"),
      ),
    ).toBe(true);
  });

  describe("la date ou la période de livraison (§ 2.6 quater)", () => {
    it("un seul jour s'écrit BT-72, sans période BG-14", () => {
      const xml = renderFacturXml(
        Invoice.issueStandalone(
          standaloneInput({ deliveryPeriod: { start: "2026-09-29", end: "2026-09-29" } }),
        ),
      );

      expect(xml).toContain(
        '<ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime><udt:DateTimeString format="102">20260929</udt:DateTimeString></ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent>',
      );
      expect(xml).not.toContain("<ram:BillingSpecifiedPeriod>");
    });

    it("une période s'écrit BG-14 (BT-73, BT-74), sans BT-72", () => {
      const xml = renderFacturXml(Invoice.issueStandalone(standaloneInput()));

      expect(xml).toContain(
        '<ram:BillingSpecifiedPeriod><ram:StartDateTime><udt:DateTimeString format="102">20260928</udt:DateTimeString></ram:StartDateTime><ram:EndDateTime><udt:DateTimeString format="102">20260930</udt:DateTimeString></ram:EndDateTime></ram:BillingSpecifiedPeriod>',
      );
      expect(xml).not.toContain("<ram:ActualDeliverySupplyChainEvent>");
    });

    it("refuse une fin avant le début, ou un jour qui n'existe pas", () => {
      expect(() =>
        Invoice.issueStandalone(
          standaloneInput({ deliveryPeriod: { start: "2026-09-30", end: "2026-09-28" } }),
        ),
      ).toThrow(InvalidInvoiceError);
      expect(() =>
        Invoice.issueStandalone(
          standaloneInput({ deliveryPeriod: { start: "2026-02-30", end: "2026-02-30" } }),
        ),
      ).toThrow(InvalidInvoiceError);
    });

    it("se fige sur la pièce telle que saisie", () => {
      const state = Invoice.issueStandalone(standaloneInput()).toState();
      expect(state.bodyVersion === INVOICE_BODY_V3 && state.deliveryPeriod).toEqual({
        start: "2026-09-28",
        end: "2026-09-30",
      });
    });
  });
});
