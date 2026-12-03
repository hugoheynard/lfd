import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { InMemoryInvoiceIssuerSettings } from "../commands/__tests__/issuer-doubles.js";
import { SettingsIssuerOpening } from "../settings-issuer-opening.js";

describe("SettingsIssuerOpening", () => {
  it("ouvre les réglages d'émission d'une société avec les défauts de déclaration", async () => {
    const issuers = new InMemoryInvoiceIssuerSettings();

    await new SettingsIssuerOpening(issuers, new DirectUnitOfWork()).openIssuer("le_1");

    expect(issuers.rows.get("le_1")?.toPersistence()).toEqual({
      legalEntityId: "le_1",
      invoicePrefix: null,
      invoiceLatePenaltyRateBasisPoints: null,
      invoiceRecoveryIndemnityCents: null,
      invoiceEarlyPaymentDiscount: null,
      transferDueDaysAfterIssue: 15,
      version: 0,
      invoicesIssued: false,
    });
  });
});
