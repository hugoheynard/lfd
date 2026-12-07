import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { InvoiceNoticeResendRefusedError } from "../../../domain/errors/invoice-notice-errors.js";
import { NOTICE_NOW, noticeWorld } from "../../services/__tests__/invoice-notice-world.js";
import { ResendInvoiceNoticeCommand } from "../resend-invoice-notice.command.js";
import { ResendInvoiceNoticeHandler } from "../resend-invoice-notice.handler.js";

/**
 * Le renvoi et la retenue (§ 14.5, S2) : un renvoi accepté pose `sent_at` dans
 * son sceau ; un refus du fournisseur ne le pose pas.
 */
function setup() {
  const w = noticeWorld();
  const handler = new ResendInvoiceNoticeHandler(
    w.invoices,
    w.documents,
    w.sender,
    inMemoryIntents(),
    w.holds,
    w.clock,
  );
  function resend(intent = "intent-1"): Promise<void> {
    return handler.execute(new ResendInvoiceNoticeCommand(w.invoice.id, "staff_1", intent));
  }
  return { ...w, resend };
}

describe("ResendInvoiceNoticeHandler — la facture retenue", () => {
  it("un renvoi accepté vaut envoi : sent_at est posé", async () => {
    const h = setup();
    await h.hold();

    await h.resend();

    expect(h.mails.awaitedReceipt).toHaveLength(1);
    expect(h.holds.rows.get(h.invoice.id)?.sentAt).toEqual(NOTICE_NOW);
  });

  it("un refus du fournisseur ne pose pas sent_at : la facture reste à envoyer", async () => {
    const h = setup();
    await h.hold();
    h.mails.failWith = new Error("rebond dur");

    await expect(h.resend()).rejects.toThrow(InvoiceNoticeResendRefusedError);

    expect(h.holds.rows.get(h.invoice.id)?.sentAt).toBeNull();
  });
});
