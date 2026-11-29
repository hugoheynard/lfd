import { OrderSettlementPayloadError } from "../../../../domain/errors/order-settlement-payload.error.js";
import { OrderCancelledEvent } from "../order-cancelled.event.js";

/**
 * L'annulation constatée au fait `order.cancelled` (`plan-pointage-avant-facture.md`,
 * § 29) : `observedCause` et `notifyCustomer`, ADDITIFS — un fait sans les
 * clés se relit `null` / `true`.
 */

const STAFF_FACT = {
  orderId: "o1",
  orderNumber: "ORD-1",
  placedByUserId: "usr_1",
  cancelledBy: "fiche_1",
  reason: "Le client a appelé",
  regime: "due",
  voucher: null,
};

function observed(): OrderCancelledEvent {
  return new OrderCancelledEvent(
    "o1",
    "ORD-1",
    "usr_1",
    "fiche_1",
    "Le client n'est pas venu",
    "account",
    null,
    null,
    "staff",
    null,
    null,
    null,
    null,
    true,
    "ready",
    "customer_absent",
    false,
  );
}

describe("OrderCancelledEvent — l'annulation constatée", () => {
  it("un fait d'avant le lot se relit sans cause, le client prévenu", () => {
    const event = OrderCancelledEvent.fromPayload(STAFF_FACT);

    expect(event.observedCause).toBeNull();
    expect(event.notifyCustomer).toBe(true);
  });

  it("la cause et le silence voyagent, et se relisent à l'identique", () => {
    const event = observed();

    expect(event.durableFact().payload).toMatchObject({
      observedCause: "customer_absent",
      notifyCustomer: false,
    });
    expect(OrderCancelledEvent.fromPayload(event.durableFact().payload)).toEqual(event);
  });

  it("une annulation ordinaire écrit `null` / `true`", () => {
    const payload = new OrderCancelledEvent(
      "o1",
      "ORD-1",
      "usr_1",
      "fiche_1",
      "Le client a appelé",
      "due",
      null,
    ).durableFact().payload;

    expect(payload).toMatchObject({ observedCause: null, notifyCustomer: true });
  });

  it.each([
    ["une cause hors liste", { ...STAFF_FACT, observedCause: "lost" }],
    ["un `notifyCustomer` qui n'est pas un booléen", { ...STAFF_FACT, notifyCustomer: "non" }],
  ])("%s : hors forme", (_, payload) => {
    expect(() => OrderCancelledEvent.fromPayload(payload)).toThrow(OrderSettlementPayloadError);
  });
});
