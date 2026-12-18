import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  InvoiceNotSettledByCardError,
  NoInvoiceOverpaymentError,
} from "../../../domain/errors/invoice-card-link-errors.js";
import { RefundInvoiceOverpaymentCommand } from "../refund-invoice-overpayment.command.js";
import { RefundInvoiceOverpaymentHandler } from "../refund-invoice-overpayment.handler.js";
import {
  FixedRetentions,
  PaymentRemainders,
  RecordingAmountRefunds,
} from "./invoice-card-link-doubles.js";

/**
 * « Rembourser le trop-perçu » (plan `plan-facture-payee-par-lien.md`,
 * § 9.1 B3) : le paiement rend ce qui dépasse ce que la facture garde, une
 * seule fois. L'horloge ne sert qu'au registre des intentions.
 */
const NOW = new Date("2026-10-20T09:00:00.000Z");

function world() {
  const retentions = new FixedRetentions();
  retentions.byInvoice.set("inv_card", {
    invoiceId: "inv_card",
    number: "FA-LFD-2026-000042",
    cardPaymentId: "cp_1",
    keptCents: 8_000,
  });
  const remainders = new PaymentRemainders();
  remainders.remainders.set("cp_1", 10_000);
  const refunds = new RecordingAmountRefunds(remainders);
  const handler = new RefundInvoiceOverpaymentHandler(
    retentions,
    remainders,
    refunds,
    new DirectUnitOfWork(),
    new OncePerIntent(new InMemoryGestureIntentLedger(), new FixedClock(NOW)),
  );
  const refund = (key = "key_1", invoiceId = "inv_card") =>
    handler.execute(new RefundInvoiceOverpaymentCommand(invoiceId, "staff_compta", key));
  return { remainders, refunds, refund };
}

describe("RefundInvoiceOverpaymentHandler", () => {
  it("rend l'écart entre l'encaissé et ce que la facture garde, au nom du staff", async () => {
    const w = world();

    await w.refund();

    expect(w.refunds.amounts).toEqual([
      {
        paymentId: "cp_1",
        amountCents: 2_000,
        nature: "adjustment",
        reason: "invoice_overpayment",
        requestedBy: "staff_compta",
      },
    ]);
  });

  it("un second clic de même intention ne rembourse pas deux fois", async () => {
    const w = world();

    await w.refund("key_1");
    await w.refund("key_1");

    expect(w.refunds.amounts).toHaveLength(1);
  });

  it("une intention neuve après le remboursement en cours : rien de plus à rendre", async () => {
    const w = world();
    await w.refund("key_1");

    await expect(w.refund("key_2")).rejects.toThrow(NoInvoiceOverpaymentError);
    expect(w.refunds.amounts).toHaveLength(1);
  });

  it("refuse sans trop-perçu, en nommant la facture", async () => {
    const w = world();
    w.remainders.remainders.set("cp_1", 8_000);

    await expect(w.refund()).rejects.toThrow(/FA-LFD-2026-000042/u);
    expect(w.refunds.amounts).toEqual([]);
  });

  it("refuse une pièce qui n'est pas réglée par carte", async () => {
    const w = world();

    await expect(w.refund("key_1", "inv_other")).rejects.toThrow(InvoiceNotSettledByCardError);
  });
});
