import { BUYER, SELLER_FACTS } from "../../entities/__tests__/invoice-fixtures.js";
import { InvoicePaymentTerms } from "../../../../issuer/domain/value-objects/invoice-payment-terms.js";
import { buyerRefusals, sellerRefusals } from "../invoice-request-refusals.js";

/** Les refus de la demande se disent par codes ; la phrase est à l'application qui la demande. */
describe("les refus de la demande de facture", () => {
  it("nomme les champs absents du vendeur par leur code", () => {
    const refusals = sellerRefusals({
      ...SELLER_FACTS,
      rcs: "",
      vatNumber: "",
      invoicePrefix: null,
      paymentTerms: InvoicePaymentTerms.empty(),
    });
    expect(refusals).toEqual([
      { code: "seller_incomplete", entityName: SELLER_FACTS.name, missing: ["rcs", "vat_number"] },
      {
        code: "payment_terms_missing",
        entityName: SELLER_FACTS.name,
        missing: ["late_penalty_rate", "recovery_indemnity", "early_payment_discount"],
      },
      { code: "invoice_prefix_missing", entityName: SELLER_FACTS.name },
    ]);
  });

  it("refuse un acheteur absent, puis un acheteur sans adresse", () => {
    expect(buyerRefusals(null)).toEqual([{ code: "buyer_unknown" }]);
    expect(buyerRefusals({ ...BUYER, billingAddressLines: [] })).toEqual([
      { code: "buyer_address_missing", buyerName: BUYER.name },
    ]);
  });
});
