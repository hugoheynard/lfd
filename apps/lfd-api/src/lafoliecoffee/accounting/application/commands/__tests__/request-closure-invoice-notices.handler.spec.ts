import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import {
  InsideUnitOfWork,
  SealingIntentLedger,
} from "../../../../../platform/intent/__tests__/sealing-intent-ledger.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { NoInvoiceNoticeToSendError } from "../../../domain/errors/invoice-notice-errors.js";
import { MemoryInvoiceNoticeHolds } from "../../services/__tests__/invoice-notice-hold-doubles.js";
import { RequestClosureInvoiceNoticesCommand } from "../request-closure-invoice-notices.command.js";
import { RequestClosureInvoiceNoticesHandler } from "../request-closure-invoice-notices.handler.js";
import { RecordingDurable } from "./notice-doubles.js";

/** Comparé au tampon posé seulement, jamais au mur. */
const NOW = new Date("2026-10-02T08:00:00.000Z");
const CLOSURE = new Date("2026-09-30T22:00:00.000Z");
const OTHER_CLOSURE = new Date("2026-08-31T22:00:00.000Z");

function setup() {
  const holds = new MemoryInvoiceNoticeHolds();
  const durable = new RecordingDurable();
  const uow = new InsideUnitOfWork();
  const ledger = new SealingIntentLedger(() => uow.inside);
  const handler = new RequestClosureInvoiceNoticesHandler(
    holds,
    durable,
    inMemoryIntents(ledger),
    new FixedClock(NOW),
    uow,
  );
  async function hold(invoiceId: string, periodClosesAt = CLOSURE): Promise<void> {
    await holds.hold({ invoiceId, legalEntityId: "le_1", periodClosesAt, heldAt: CLOSURE });
  }
  function click(intent = "intent-1"): Promise<void> {
    return handler.execute(
      new RequestClosureInvoiceNoticesCommand("le_1", CLOSURE.toISOString(), "staff_1", intent),
    );
  }
  return { holds, durable, ledger, hold, click };
}

describe("RequestClosureInvoiceNoticesHandler — « Envoyer aux clients »", () => {
  it("aucune retenue non envoyée : refus nommé (409), rien n'est publié", async () => {
    const h = setup();
    await h.hold("inv_sent");
    await h.holds.markSent("inv_sent", NOW);
    await h.hold("inv_other", OTHER_CLOSURE);

    await expect(h.click()).rejects.toThrow(NoInvoiceNoticeToSendError);
    expect(h.durable.facts).toEqual([]);
  });

  it("pose la demande sur les retenues non envoyées de LA clôture et publie un fait par facture, scellé dans la transaction", async () => {
    const h = setup();
    await h.hold("inv_b");
    await h.hold("inv_a");
    await h.hold("inv_sent");
    await h.holds.markSent("inv_sent", CLOSURE);
    await h.hold("inv_other", OTHER_CLOSURE);

    await h.click();

    expect(h.holds.rows.get("inv_a")).toMatchObject({
      sendRequestedAt: NOW,
      sendRequestedBy: "staff_1",
      sentAt: null,
    });
    expect(h.holds.rows.get("inv_sent")?.sendRequestedAt).toBeNull();
    expect(h.holds.rows.get("inv_other")?.sendRequestedAt).toBeNull();
    expect(h.durable.facts).toEqual([
      {
        type: "invoice.notice_send_requested",
        key: "invoice.notice_send_requested:inv_a:intent-1",
        payload: { invoiceId: "inv_a" },
      },
      {
        type: "invoice.notice_send_requested",
        key: "invoice.notice_send_requested:inv_b:intent-1",
        payload: { invoiceId: "inv_b" },
      },
    ]);
    expect(h.ledger.resolutions).toEqual(["in tx"]);
  });

  it("le même clic rejoué ne republie rien ; un nouveau clic redemande ce qui n'est pas parti", async () => {
    const h = setup();
    await h.hold("inv_a");

    await h.click("intent-1");
    await h.click("intent-1");
    await h.click("intent-2");

    expect(h.durable.facts.map((fact) => fact.key)).toEqual([
      "invoice.notice_send_requested:inv_a:intent-1",
      "invoice.notice_send_requested:inv_a:intent-2",
    ]);
  });
});
