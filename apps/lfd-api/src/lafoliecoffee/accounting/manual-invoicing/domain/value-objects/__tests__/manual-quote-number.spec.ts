import { InvalidManualInvoicingReferenceError } from "../../errors/manual-invoicing-reference-errors.js";
import { ManualQuoteNumber } from "../manual-quote-number.js";

describe("ManualQuoteNumber", () => {
  it("compose DV-<préfixe>-<année>-<rang sur six chiffres>", () => {
    expect(ManualQuoteNumber.compose("LFD", 2026, 12).value).toBe("DV-LFD-2026-000012");
  });

  it("refuse un préfixe, une année ou un rang hors bornes", () => {
    expect(() => ManualQuoteNumber.compose("lfd", 2026, 1)).toThrow(
      InvalidManualInvoicingReferenceError,
    );
    expect(() => ManualQuoteNumber.compose("LFD", 26, 1)).toThrow(
      InvalidManualInvoicingReferenceError,
    );
    expect(() => ManualQuoteNumber.compose("LFD", 2026, 0)).toThrow(
      InvalidManualInvoicingReferenceError,
    );
    expect(() => ManualQuoteNumber.compose("LFD", 2026, 1_000_000)).toThrow(
      InvalidManualInvoicingReferenceError,
    );
  });
});
