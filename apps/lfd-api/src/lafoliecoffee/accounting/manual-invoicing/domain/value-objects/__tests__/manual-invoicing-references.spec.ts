import { InvalidManualInvoicingReferenceError } from "../../errors/manual-invoicing-reference-errors.js";
import { assertCalendarDay } from "../calendar-day.js";
import {
  defaultManualInvoiceSettings,
  manualInvoiceSettingsOf,
} from "../manual-invoice-settings.js";
import { ProductAccount } from "../product-account.js";
import { VatRatePercent } from "../vat-rate-percent.js";

describe("les valeurs du référentiel de la facture libre", () => {
  it("un taux garde ses centièmes et s'écrit à deux décimales", () => {
    expect(VatRatePercent.of(5.5).value).toBe(5.5);
    expect(VatRatePercent.of(5.5).toColumn()).toBe("5.50");
    expect(VatRatePercent.of(2.1).equals(VatRatePercent.of(2.1))).toBe(true);
    expect(() => VatRatePercent.of(100)).toThrow(InvalidManualInvoicingReferenceError);
    expect(() => VatRatePercent.of(Number.NaN)).toThrow(InvalidManualInvoicingReferenceError);
  });

  it("un compte de produit est de classe 70, six chiffres", () => {
    expect(ProductAccount.of(" 701400 ").value).toBe("701400");
    expect(() => ProductAccount.of("706000a")).toThrow(InvalidManualInvoicingReferenceError);
  });

  it("un jour existe au calendrier", () => {
    expect(assertCalendarDay("jour", "2028-02-29")).toBe("2028-02-29");
    expect(() => assertCalendarDay("jour", "2027-02-29")).toThrow(
      InvalidManualInvoicingReferenceError,
    );
    expect(() => assertCalendarDay("jour", "1/2/2027")).toThrow(
      InvalidManualInvoicingReferenceError,
    );
  });

  it("les réglages par défaut : J+30, virement, devis à 30 jours, sans compte commun, envoi manuel", () => {
    expect(defaultManualInvoiceSettings("le_1")).toEqual({
      legalEntityId: "le_1",
      paymentDueDays: 30,
      defaultPaymentChoice: "transfer",
      quoteValidityDays: 30,
      sundryCustomersLedgerCode: null,
      noticeSending: "manual",
      directDebitOpen: false,
    });
  });

  it("des réglages hors bornes sont refusés ; un code commun vide s'écrit absent", () => {
    const base = defaultManualInvoiceSettings("le_1");

    expect(() => manualInvoiceSettingsOf({ ...base, paymentDueDays: -1 })).toThrow(
      InvalidManualInvoicingReferenceError,
    );
    expect(() => manualInvoiceSettingsOf({ ...base, quoteValidityDays: 0 })).toThrow(
      InvalidManualInvoicingReferenceError,
    );
    expect(manualInvoiceSettingsOf({ ...base, sundryCustomersLedgerCode: "  " })).toMatchObject({
      sundryCustomersLedgerCode: null,
    });
  });
});
