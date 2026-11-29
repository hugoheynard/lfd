import { OrderCancelledEvent } from "../../../../orders/cancellation/domain/events/order-cancelled.event.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { InMemoryNoticeRules, InMemoryNoticeSwitches } from "../../__tests__/notice-doubles.js";
import {
  chaletOrder,
  FixedLifecycle,
  FixedMembers,
  FixedOrderSummaries,
  MemoryNoticeJournal,
  RecordingNoticeMails,
} from "../../__tests__/order-notice-doubles.js";
import { PrincipalNoticeSender } from "../../services/principal-notice.sender.js";
import { SubAccountNoticeDispatcher } from "../../services/sub-account-notice.dispatcher.js";
import { NotifyPrincipalOnOrderCancelled } from "../notify-principal-on-order-cancelled.handler.js";

/**
 * L'avis au compte principal se tait avec le client
 * (`plan-pointage-avant-facture.md`, § 30) : une annulation constatée que
 * l'équipe n'a pas choisi d'annoncer ne s'annonce à personne.
 */

function build() {
  const mailer = new RecordingNoticeMails();
  const dispatcher = new SubAccountNoticeDispatcher(
    new FixedOrderSummaries([chaletOrder({ placedByUserId: "buyer" })]),
    new PrincipalNoticeSender(
      new InMemoryNoticeSwitches("alpes"),
      new FixedLifecycle(new Map([["alpes", "active"]])),
      new InMemoryNoticeRules(),
      new FixedMembers(
        new Map([["alpes", [{ userId: "owner", email: "owner@alpes.test", role: "owner" }]]]),
      ),
      new MemoryNoticeJournal(),
      new FixedClock(new Date(Date.UTC(2030, 0, 1, 10))),
      mailer,
    ),
  );
  return { mailer, cancelled: new NotifyPrincipalOnOrderCancelled(dispatcher) };
}

function factOf(notifyCustomer: boolean) {
  return {
    eventId: "evt_c",
    type: "order.cancelled",
    payload: new OrderCancelledEvent(
      "o1",
      "ORD-0001",
      "buyer",
      "staff_1",
      "Doublon de la commande du matin",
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
      "duplicate",
      notifyCustomer,
    ).durableFact().payload,
  };
}

describe("NotifyPrincipalOnOrderCancelled — l'annulation constatée", () => {
  it("se tait quand le fait dit `notifyCustomer: false`", async () => {
    const { mailer, cancelled } = build();

    await cancelled.handle(factOf(false));

    expect(mailer.sent).toEqual([]);
  });

  it("prévient le principal quand l'équipe a prévenu le client", async () => {
    const { mailer, cancelled } = build();

    await cancelled.handle(factOf(true));

    expect(mailer.sent.length).toBeGreaterThan(0);
  });
});
