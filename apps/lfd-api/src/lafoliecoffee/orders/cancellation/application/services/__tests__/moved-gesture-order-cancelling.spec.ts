import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import {
  MovedGestureOrderEngagedError,
  MovedGestureOrderNotCancelledError,
} from "../../../domain/errors/moved-gesture-order-errors.js";
import {
  MovedGestureOrderRepository,
  type CancelledGestureOrder,
  type MovedGestureOrderRecord,
} from "../../../domain/ports/moved-gesture-order.repository.js";
import type { AccountEngagement } from "../../../../domain/ports/account-order-engagement.js";
import { ScriptedEngagements } from "../../commands/__tests__/cancellation-doubles.js";
import { MovedGestureOrderCancelling } from "../moved-gesture-order-cancelling.js";

/**
 * **Un complément « geste » ramené sur le bon de son origine**
 * (`plan-geste-sur-le-bon.md`, § 4.2) : annulé en doublon, son encaissement
 * fermé, UN seul fait — jamais `order.cancelled`.
 */

const NOW = new Date(5_000);

class Orders extends MovedGestureOrderRepository {
  readonly records: MovedGestureOrderRecord[] = [];
  answer: CancelledGestureOrder | null = {
    orderNumber: "ORD-788",
    keptOrderNumber: "ORD-548",
    totalHtCents: 476,
    totalCents: 502,
  };

  cancelMovedToNote(record: MovedGestureOrderRecord): Promise<CancelledGestureOrder | null> {
    this.records.push(record);
    return Promise.resolve(this.answer);
  }
}

function scene(engagement: AccountEngagement = { kind: "free" }) {
  const orders = new Orders();
  const engagements = new ScriptedEngagements(engagement);
  const events = new RecordingPublisher();
  const service = new MovedGestureOrderCancelling(orders, engagements, events, new FixedClock(NOW));
  const cancel = () =>
    service.cancelMovedToNote({
      orderId: "ord_788",
      keptOrderId: "ord_548",
      staffUserId: "fiche-auteur",
      proposalId: "prop_1",
      reason: "Autre — abîmés",
    });
  return { orders, engagements, events, cancel };
}

describe("MovedGestureOrderCancelling", () => {
  it("🔴 annule en gardant l'origine, ferme l'encaissement, et ne publie que son fait", async () => {
    const { orders, engagements, events, cancel } = scene();

    await cancel();

    expect(orders.records).toEqual([
      {
        orderId: "ord_788",
        keptOrderId: "ord_548",
        cancelledBy: "fiche-auteur",
        reason: "Autre — abîmés",
        cancelledAt: NOW,
      },
    ]);
    expect(engagements.closed).toEqual([{ orderId: "ord_788", amountCents: 502, at: NOW }]);
    expect(events.factTypes()).toEqual(["order.gesture_moved_to_note"]);
  });

  it("🔴 un complément engagé n'est pas touché", async () => {
    const { orders, events, cancel } = scene({
      kind: "invoiced",
      invoiceNumber: "F-1",
      issuedOn: "2030-01-31",
    });

    await expect(cancel()).rejects.toBeInstanceOf(MovedGestureOrderEngagedError);
    expect(orders.records).toEqual([]);
    expect(events.factTypes()).toEqual([]);
  });

  it("une écriture qui ne franchit pas lève : la revue entière tombe", async () => {
    const { orders, engagements, cancel } = scene();
    orders.answer = null;

    await expect(cancel()).rejects.toBeInstanceOf(MovedGestureOrderNotCancelledError);
    expect(engagements.closed).toEqual([]);
  });
});
