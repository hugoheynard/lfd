import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { InvoiceCollection } from "../../../domain/entities/invoice-collection.js";
import {
  InvoiceCollectionTransitionError,
  InvoiceNotAwaitingCollectionError,
} from "../../../domain/errors/invoice-collection-errors.js";
import { InvoiceSettledOtherwiseEvent } from "../../../domain/events/collection.events.js";
import { SettleInvoiceOtherwiseCommand } from "../settle-invoice-otherwise.command.js";
import { SettleInvoiceOtherwiseHandler } from "../settle-invoice-otherwise.handler.js";
import { MemoryInvoiceCollections } from "./collection-doubles.js";

/** « Réglée autrement » d'une facture libre. L'instant n'est que recopié. */
const AT = new Date("2026-10-02T09:00:00.000Z");

function harness() {
  const invoices = new MemoryInvoiceCollections();
  const invoice = InvoiceCollection.await({
    invoiceId: "inv_1",
    invoiceNumber: "FA-1",
    amountCents: 19_800,
    issuedAt: AT,
  });
  invoices.saved.set("inv_1", invoice);
  const events = new RecordingPublisher();
  const handler = new SettleInvoiceOtherwiseHandler(
    invoices,
    new FixedClock(AT),
    events,
    new DirectUnitOfWork(),
  );
  const settle = (invoiceId = "inv_1") =>
    handler.execute(new SettleInvoiceOtherwiseCommand(invoiceId, " chèque 12 ", "staff_1"));
  return { invoice, events, settle };
}

describe("« Réglée autrement » d'une facture libre", () => {
  it("la sort du prélèvement, et le journal garde d'où elle vient", async () => {
    const { invoice, events, settle } = harness();
    invoice.exclude("no_mandate", AT);

    await settle();

    expect(invoice.toPersistence()).toMatchObject({
      state: "settled_otherwise",
      settledNote: "chèque 12",
    });
    expect(events.published).toEqual([
      new InvoiceSettledOtherwiseEvent(
        { id: "inv_1", number: "FA-1" },
        AT,
        19_800,
        "excluded",
        "chèque 12",
      ),
    ]);
  });

  it("refuse une facture déjà dans un lot, sans rien noter", async () => {
    const { invoice, events, settle } = harness();
    invoice.batch("lot", 1, AT);

    await expect(settle()).rejects.toThrow(InvoiceCollectionTransitionError);
    expect(events.published).toEqual([]);
  });

  it("nomme le bon geste quand la facture n'est pas au prélèvement", async () => {
    await expect(harness().settle("inv_bons")).rejects.toThrow(InvoiceNotAwaitingCollectionError);
  });
});
