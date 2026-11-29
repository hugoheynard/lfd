import { OrderCancelledEvent } from "../../../domain/events/order-cancelled.event.js";
import { SendOrderCancelledMail } from "../send-order-cancelled-mail.handler.js";
import {
  OneOrderReader,
  OneRecipientReader,
  RecordingMail,
  orderView,
} from "../../../../application/handlers/__tests__/payment-failure-doubles.js";
import { AT_PLACEMENT } from "../../../../domain/services/order-sheet.js";

/**
 * Le silence de l'annulation constatée (`plan-pointage-avant-facture.md`,
 * § 29) : « Prévenir le client par e-mail » décochée → aucun courriel.
 */

function subscriber() {
  const mailer = new RecordingMail();
  const orders = new OneOrderReader({
    view: orderView("cancelled", "not_required"),
    companyId: null,
    placedByUserId: "user_7",
    stripePaymentIntentId: null,
    clientele: "public",
    entryOrigin: null,
    loyaltyVoucherId: null,
    billedCustomer: null,
    buyerPhone: null,
    revision: AT_PLACEMENT,
  });
  return {
    mailer,
    handler: new SendOrderCancelledMail(
      orders,
      new OneRecipientReader("camille@example.test"),
      mailer,
    ),
  };
}

function factOf(notifyCustomer: boolean) {
  return new OrderCancelledEvent(
    "order_1",
    "ORD-0001",
    "user_7",
    "fiche-marie",
    "Le client n'est pas venu",
    "free",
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
    notifyCustomer,
  ).durableFact();
}

describe("SendOrderCancelledMail — l'annulation constatée", () => {
  it("se tait quand le fait dit `notifyCustomer: false`", async () => {
    const { mailer, handler } = subscriber();
    const fact = factOf(false);

    await handler.handle({ eventId: "evt_1", type: fact.type, payload: fact.payload });

    expect(mailer.queued).toEqual([]);
  });

  it("écrit au client quand l'équipe l'a demandé", async () => {
    const { mailer, handler } = subscriber();
    const fact = factOf(true);

    await handler.handle({ eventId: "evt_1", type: fact.type, payload: fact.payload });

    expect(mailer.queued).toHaveLength(1);
  });
});
