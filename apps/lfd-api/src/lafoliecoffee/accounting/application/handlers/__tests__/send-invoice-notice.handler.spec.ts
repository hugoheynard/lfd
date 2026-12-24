import { HeldAfterCommit } from "../../../../../platform/database/__tests__/held-after-commit.js";
import { BackgroundWork } from "../../../../../platform/events/background-work.js";
import { INVOICE_ISSUED } from "../../../../../invoicing/channels/facts/index.js";
import { MemoryInvoiceById } from "../../../../../invoicing/channels/__tests__/invoice-reader-doubles.js";
import {
  Invoice,
  issueInput,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { noticeWorld } from "../../services/__tests__/invoice-notice-world.js";
import { SendInvoiceNotice } from "../send-invoice-notice.handler.js";

/**
 * L'abonné de `invoice.issued` et la retenue (§ 14.5, S3) : une facture
 * retenue rend son PDF et n'envoie rien ; sans retenue, elle part.
 */
function setup() {
  const w = noticeWorld();
  const afterCommit = new HeldAfterCommit();
  const work = new BackgroundWork();
  const handler = new SendInvoiceNotice(
    w.invoices,
    w.documents,
    w.sender,
    w.holds,
    afterCommit,
    work,
  );
  async function deliver(): Promise<void> {
    await handler.handle({
      eventId: "evt_1",
      type: INVOICE_ISSUED,
      payload: { invoiceId: w.invoice.id },
    });
    await afterCommit.commit();
    await work.whenIdle();
  }
  return { ...w, deliver };
}

describe("SendInvoiceNotice — la facture retenue hors du mode automatique", () => {
  it("retenue : le PDF est rendu, aucun e-mail n'est demandé", async () => {
    const h = setup();
    await h.hold();

    await h.deliver();

    expect(h.documents.rendered).toEqual([h.invoice.id]);
    expect(h.mails.queued).toEqual([]);
    expect(h.events.factTypes()).toEqual([]);
  });

  it("sans retenue (mode automatique, ou émise avant) : elle part comme toujours", async () => {
    const h = setup();

    await h.deliver();

    expect(h.documents.rendered).toEqual([h.invoice.id]);
    expect(h.mails.queued.map((mail) => mail.idempotencyKey)).toEqual([
      `invoice.notice:${h.invoice.id}:contact:1`,
    ]);
  });

  it("retenue déjà envoyée : elle n'est plus retenue, l'e-mail part", async () => {
    const h = setup();
    await h.hold();
    await h.holds.markSent(h.invoice.id, new Date(0));

    await h.deliver();

    expect(h.mails.queued).toHaveLength(1);
  });
});

describe("SendInvoiceNotice — les pièces d'une autre application", () => {
  /**
   * Régression : `invoice.issued` est publié pour toute application qui facture ;
   * sans filtre, la facture d'un achat de billets serait partie par l'e-mail du
   * commerce, ou aurait écrit `invoice.notice_failed` faute de contact.
   */
  it("une facture vendue par Folie Events : ni rendu, ni e-mail, ni fait", async () => {
    const w = noticeWorld();
    const ticketInvoice = Invoice.issue(
      issueInput({ id: "inv_billets", issuingApplication: "folie-event" }),
    );
    const afterCommit = new HeldAfterCommit();
    const work = new BackgroundWork();
    const handler = new SendInvoiceNotice(
      new MemoryInvoiceById([ticketInvoice]),
      w.documents,
      w.sender,
      w.holds,
      afterCommit,
      work,
    );

    await handler.handle({
      eventId: "evt_billets",
      type: INVOICE_ISSUED,
      payload: { invoiceId: ticketInvoice.id },
    });
    await afterCommit.commit();
    await work.whenIdle();

    expect(w.documents.rendered).toEqual([]);
    expect(w.mails.queued).toEqual([]);
    expect(w.events.factTypes()).toEqual([]);
  });
});
