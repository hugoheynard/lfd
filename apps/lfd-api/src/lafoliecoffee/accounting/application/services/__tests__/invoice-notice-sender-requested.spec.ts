import { noticeWorld, NOTICE_NOW } from "./invoice-notice-world.js";

/**
 * Le rappel de `send` (plan `plan-page-procedure-de-prelevement.md`, § 14.5,
 * B1) : `sent_at` se pose dans la transaction qui écrit les demandes d'e-mail,
 * jamais avant, et jamais quand rien n'est demandé.
 */
describe("InvoiceNoticeSender.send — le rappel des demandes écrites", () => {
  it("est appelé DANS la transaction, après les demandes et leur fait", async () => {
    const w = noticeWorld();
    await w.hold();
    const seen: { open: boolean; queued: number; facts: number }[] = [];

    await w.sender.send(w.invoice.id, null, async () => {
      seen.push({
        open: w.uow.open,
        queued: w.mails.queued.length,
        facts: w.events.factTypes().length,
      });
      await w.holds.markSent(w.invoice.id, NOTICE_NOW);
    });

    expect(seen).toEqual([{ open: true, queued: 1, facts: 1 }]);
    expect(w.holds.rows.get(w.invoice.id)?.sentAt).toEqual(NOTICE_NOW);
  });

  it("personne à prévenir : rien n'est demandé, le rappel n'est pas appelé", async () => {
    const w = noticeWorld({ contacts: { billingContacts: [], owner: null } });
    let called = false;

    await w.sender.send(w.invoice.id, null, () => {
      called = true;
      return Promise.resolve();
    });

    expect(called).toBe(false);
    expect(w.mails.queued).toEqual([]);
  });
});
