import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { InvalidOrderRefundError } from "../../domain/refund-errors.js";
import { OrderRefundOutcomes } from "../order-refund-outcomes.js";
import { RecordedRefunds } from "./refund-doubles.js";

// La date n'est comparée à rien : elle est recopiée.
const NOW = new Date("2026-03-01T10:00:00.000Z");

describe("OrderRefundOutcomes (plan-e5 § 6.1)", () => {
  it("recopie la position à l'heure de l'horloge ; une issue rejouée réécrit la même ligne", async () => {
    const projection = new RecordedRefunds();
    const outcomes = new OrderRefundOutcomes(projection, new FixedClock(NOW));
    const issue = { purchaseId: "p1", legalEntityId: "arcs", paidCents: 3000, refundedCents: 1500 };

    await outcomes.record(issue);
    await outcomes.record(issue);

    expect([...projection.rows.values()]).toEqual([{ ...issue, updatedAt: NOW }]);
  });

  it("n'écrit rien d'une position incohérente", async () => {
    const projection = new RecordedRefunds();
    const outcomes = new OrderRefundOutcomes(projection, new FixedClock(NOW));
    await expect(
      outcomes.record({
        purchaseId: "p1",
        legalEntityId: "arcs",
        paidCents: 10,
        refundedCents: 20,
      }),
    ).rejects.toThrow(InvalidOrderRefundError);
    expect(projection.rows.size).toBe(0);
  });
});
