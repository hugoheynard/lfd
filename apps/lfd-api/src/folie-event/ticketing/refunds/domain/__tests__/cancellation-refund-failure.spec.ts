import {
  CancellationRefundFailure,
  SET_ASIDE_AFTER_FAILURES,
} from "../cancellation-refund-failure.js";
import { InvalidCancellationRefundFailureError } from "../event-cancellation-errors.js";

// Les dates ne se comparent qu'entre elles : le domaine ne lit aucune horloge.
const AT = new Date("2026-03-20T21:00:00.000Z");
const LATER = new Date("2026-03-20T21:05:00.000Z");
const KEY = { eventCancellationId: "ec1", purchaseId: "p1", legalEntityId: "arcs", eventId: "e1" };

function failedTimes(times: number): CancellationRefundFailure {
  const failure = CancellationRefundFailure.first(KEY, AT, "refus 1");
  for (let n = 2; n <= times; n += 1) {
    failure.record(LATER, `refus ${String(n)}`);
  }
  return failure;
}

describe("CancellationRefundFailure — les échecs de l'exécuteur (plan-e5, § 12.6)", () => {
  it("compte chaque échec et garde le dernier refus, sans mettre de côté avant le cinquième", () => {
    const failure = failedTimes(SET_ASIDE_AFTER_FAILURES - 1);
    expect(failure.snapshot()).toMatchObject({
      failures: SET_ASIDE_AFTER_FAILURES - 1,
      lastError: `refus ${String(SET_ASIDE_AFTER_FAILURES - 1)}`,
      setAsideAt: null,
    });
    expect(failure.isSetAside).toBe(false);
  });

  it("au cinquième, la met de côté une fois : un échec de plus ne resonne pas", () => {
    const failure = failedTimes(SET_ASIDE_AFTER_FAILURES - 1);
    expect(failure.record(LATER, "encore")).toBe(true);
    expect(failure.snapshot().setAsideAt).toBe(LATER);
    expect(failure.record(LATER, "et encore")).toBe(false);
  });

  it("le refus gardé est borné", () => {
    const failure = CancellationRefundFailure.first(KEY, AT, "x".repeat(5000));
    expect(failure.snapshot().lastError).toHaveLength(1000);
  });

  it("relancée, elle revient au balayage, son compte à zéro ; relancée deux fois, rien de plus", () => {
    const failure = failedTimes(SET_ASIDE_AFTER_FAILURES);
    expect(failure.retry("staff-1", LATER)).toBe(true);
    expect(failure.snapshot()).toMatchObject({
      failures: 0,
      setAsideAt: null,
      retriedAt: LATER,
      retriedBy: "staff-1",
    });
    expect(failure.retry("staff-1", LATER)).toBe(false);
  });

  it("une commande pas mise de côté ne se relance pas", () => {
    expect(failedTimes(2).retry("staff-1", LATER)).toBe(false);
  });

  it("relue avec un compte négatif, elle est refusée", () => {
    const snapshot = { ...failedTimes(1).snapshot(), failures: -1 };
    expect(() => CancellationRefundFailure.restore(snapshot)).toThrow(
      InvalidCancellationRefundFailureError,
    );
  });
});
