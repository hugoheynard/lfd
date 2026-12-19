import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import { Locks } from "../../../purchase/application/__tests__/purchase-doubles.js";
import { Names } from "../../../registration/application/__tests__/registration-doubles.js";
import { GuestDesk } from "../../../shared/application/guest-desk.js";
import {
  CancellationRefundFailure,
  SET_ASIDE_AFTER_FAILURES,
} from "../../domain/cancellation-refund-failure.js";
import { CancellationRefundFailureNotFoundError } from "../../domain/event-cancellation-errors.js";
import {
  RetryCancellationRefundCommand,
  RetryCancellationRefundHandler,
} from "../retry-cancellation-refund.js";
import { Failures } from "./failure-doubles.js";

// Les dates ne se comparent qu'entre elles : l'horloge est fixée.
const AT = new Date("2026-03-20T21:00:00.000Z");
const KEY = { eventCancellationId: "ec1", purchaseId: "p1", legalEntityId: "arcs", eventId: "e1" };

function scene(failedTimes: number, companies: readonly string[] = ["arcs"]) {
  const failures = new Failures();
  const failure = CancellationRefundFailure.first(KEY, AT, "au-delà du reste");
  for (let n = 1; n < failedTimes; n += 1) {
    failure.record(AT, "au-delà du reste");
  }
  failures.rows.set("ec1:p1", failure);
  const journal = new RecordingJournal();
  const desk = new GuestDesk(new Scopes(companies), new Names(), journal, new DirectUnitOfWork());
  const handler = new RetryCancellationRefundHandler(
    desk,
    new Locks([]),
    failures,
    new FixedClock(AT),
  );
  const retry = (purchaseId = "p1") =>
    handler.execute(new RetryCancellationRefundCommand("ec1", purchaseId, "staff-1"));
  return { failures, journal, retry };
}

describe("RetryCancellationRefundHandler — relancer une commande mise de côté (plan-e5, § 12.6)", () => {
  it("la remet au balayage, son compte à zéro, et le journal le dit", async () => {
    const { failures, journal, retry } = scene(SET_ASIDE_AFTER_FAILURES);

    await retry();

    expect(failures.rows.get("ec1:p1")?.snapshot()).toMatchObject({
      failures: 0,
      setAsideAt: null,
      retriedBy: "staff-1",
    });
    expect(journal.facts).toMatchObject([
      {
        type: "folie_event_purchase.cancellation_refund_retried",
        payload: { eventCancellationId: "ec1", failures: SET_ASIDE_AFTER_FAILURES },
      },
    ]);
  });

  it("rejouée, ou sur une commande pas mise de côté : rien ne s'écrit", async () => {
    const { journal, retry } = scene(SET_ASIDE_AFTER_FAILURES);
    await retry();
    await retry();
    expect(journal.facts).toHaveLength(1);

    const notAside = scene(2);
    await notAside.retry();
    expect(notAside.journal.facts).toEqual([]);
  });

  it("une commande sans échec, ou d'une autre société, répond introuvable", async () => {
    await expect(scene(SET_ASIDE_AFTER_FAILURES).retry("p9")).rejects.toThrow(
      CancellationRefundFailureNotFoundError,
    );
    await expect(scene(SET_ASIDE_AFTER_FAILURES, ["autre"]).retry()).rejects.toThrow(
      CancellationRefundFailureNotFoundError,
    );
  });
});
