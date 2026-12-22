import { OrderAbandonedEvent, OrderAbandonedPayloadError } from "../order-abandoned.event.js";

describe("OrderAbandonedEvent — fait durable", () => {
  const event = new OrderAbandonedEvent("order_9", "ORD-9", "user_7", "failed");

  it("une clé par commande, et se relit à l'identique", () => {
    const fact = event.durableFact();
    expect(fact.type).toBe("order.abandoned");
    expect(fact.key).toBe("order.abandoned:order_9");
    expect(OrderAbandonedEvent.fromPayload(fact.payload)).toEqual(event);
  });

  it.each([
    ["une issue hors registre", { outcome: "refunded" }],
    ["une commande absente", { orderId: "" }],
    ["un numéro absent", { orderNumber: undefined }],
    ["un auteur qui n'est pas un texte", { placedByUserId: 7 }],
  ])("refuse %s", (_case, override) => {
    expect(() =>
      OrderAbandonedEvent.fromPayload({ ...event.durableFact().payload, ...override }),
    ).toThrow(OrderAbandonedPayloadError);
  });
});
