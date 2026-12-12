import { manualInvoiceNoticeState } from "../manual-invoice-notice-state.js";

const REQUESTED = new Date(0);

describe("l'état de l'e-mail d'une facture libre", () => {
  it("une demande d'e-mail existe : envoyée, même si personne n'est plus joignable aujourd'hui", () => {
    expect(
      manualInvoiceNoticeState({ firstRequestedAt: REQUESTED, held: false, recipientCount: 0 }),
    ).toBe("sent");
  });

  it("personne à qui l'envoyer : ni retenue ni attente ne valent, le PDF se remet à la main", () => {
    expect(
      manualInvoiceNoticeState({ firstRequestedAt: null, held: true, recipientCount: 0 }),
    ).toBe("no_recipient");
  });

  it("retenue en envoi manuel : elle attend « Envoyer la facture »", () => {
    expect(
      manualInvoiceNoticeState({ firstRequestedAt: null, held: true, recipientCount: 1 }),
    ).toBe("held");
  });

  it("sans retenue ni demande : l'envoi automatique est en cours", () => {
    expect(
      manualInvoiceNoticeState({ firstRequestedAt: null, held: false, recipientCount: 2 }),
    ).toBe("pending");
  });
});
