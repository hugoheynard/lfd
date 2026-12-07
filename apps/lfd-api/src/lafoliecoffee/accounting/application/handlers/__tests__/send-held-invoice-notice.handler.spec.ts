import { HeldAfterCommit } from "../../../../../platform/database/__tests__/held-after-commit.js";
import { BackgroundWork } from "../../../../../platform/events/background-work.js";
import { INVOICE_NOTICE_SEND_REQUESTED } from "../../../domain/events/invoice-notice-send-requested.fact.js";
import { NOTICE_NOW, noticeWorld } from "../../services/__tests__/invoice-notice-world.js";
import { SendHeldInvoiceNotice } from "../send-held-invoice-notice.handler.js";

/**
 * L'abonné de `invoice.notice_send_requested` (§ 14.5) : le PDF, puis l'envoi
 * sous la clé de l'envoi d'origine, `sent_at` posé avec les demandes ; une
 * retenue déjà envoyée n'envoie rien.
 */
function setup() {
  const w = noticeWorld();
  const afterCommit = new HeldAfterCommit();
  const work = new BackgroundWork();
  const handler = new SendHeldInvoiceNotice(
    w.documents,
    w.sender,
    w.holds,
    w.holds,
    w.clock,
    afterCommit,
    work,
  );
  function receive(): Promise<void> {
    return handler.handle({
      eventId: "evt_1",
      type: INVOICE_NOTICE_SEND_REQUESTED,
      payload: { invoiceId: w.invoice.id },
    });
  }
  async function deliver(): Promise<void> {
    await receive();
    await afterCommit.commit();
    await work.whenIdle();
  }
  return { ...w, receive, deliver };
}

describe("SendHeldInvoiceNotice — « Envoyer aux clients »", () => {
  it("rien ne part avant la validation de la transaction du reçu", async () => {
    const h = setup();
    await h.hold();

    await h.receive();

    expect(h.mails.queued).toEqual([]);
    expect(h.holds.rows.get(h.invoice.id)?.sentAt).toBeNull();
  });

  it("rend le PDF, demande l'e-mail sous la clé d'origine, et pose sent_at", async () => {
    const h = setup();
    await h.hold();

    await h.deliver();

    expect(h.documents.rendered).toEqual([h.invoice.id]);
    expect(h.mails.queued.map((mail) => mail.idempotencyKey)).toEqual([
      `invoice.notice:${h.invoice.id}:contact:1`,
    ]);
    expect(h.holds.rows.get(h.invoice.id)?.sentAt).toEqual(NOTICE_NOW);
  });

  it("n'envoie pas deux fois : une seconde livraison après l'envoi ne demande rien", async () => {
    const h = setup();
    await h.hold();
    await h.deliver();

    await h.deliver();

    expect(h.mails.queued).toHaveLength(1);
    expect(h.documents.rendered).toEqual([h.invoice.id]);
  });

  it("une facture sans retenue n'envoie rien : elle est partie à son émission", async () => {
    const h = setup();

    await h.deliver();

    expect(h.mails.queued).toEqual([]);
    expect(h.documents.rendered).toEqual([]);
  });
});
