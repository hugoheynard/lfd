import {
  RefundDecision,
  type CancellationRefundInput,
  type PurchasedTicket,
} from "../refund-decision.js";
import { PurchaseNotRefundableError } from "../refund-errors.js";

const AT = new Date(0);

function ticket(id: string, over: Partial<PurchasedTicket> = {}): PurchasedTicket {
  return {
    id,
    state: "valid",
    cancellationReason: null,
    priceCents: 1500,
    vatRatePercent: 5.5,
    refunded: false,
    ...over,
  };
}

function input(over: Partial<CancellationRefundInput> = {}): CancellationRefundInput {
  return {
    id: "rd1",
    purchase: {
      id: "pu1",
      legalEntityId: "arcs",
      eventId: "e1",
      state: "paid",
      wholeRefunded: false,
    },
    tickets: [ticket("tk1"), ticket("tk2", { priceCents: 1200 })],
    eventCancellationId: "ec1",
    decidedBy: "staff-1",
    at: AT,
    ...over,
  };
}

describe("RefundDecision.forEventCancellation (plan-e5 § 6.4)", () => {
  it("tous les billets valides : la commande entière, au nom de l'annulation", () => {
    const decision = RefundDecision.forEventCancellation(input());
    expect(decision?.snapshot()).toMatchObject({
      reason: "event_cancelled",
      scope: "whole_purchase",
      eventCancellationId: "ec1",
      decidedBy: "staff-1",
      lines: [
        { ticketId: "tk1", amountCents: 1500 },
        { ticketId: "tk2", amountCents: 1200 },
      ],
    });
    expect(decision?.amountCents).toBe(2700);
  });

  it("un billet entré reste et ne se rend pas (question 4) : la décision ne vise que les autres", () => {
    const decision = RefundDecision.forEventCancellation(
      input({ tickets: [ticket("tk1", { state: "used" }), ticket("tk2")] }),
    );
    expect(decision?.snapshot()).toMatchObject({ scope: "tickets", lines: [{ ticketId: "tk2" }] });
  });

  // Sans ce filtre, `refund_decision_line_ticket_key` refuserait la décision entière.
  it("un billet déjà rendu par une décision (une demande accordée) est laissé de côté", () => {
    const decision = RefundDecision.forEventCancellation(
      input({
        tickets: [
          ticket("tk1", { state: "cancelled", cancellationReason: "refunded", refunded: true }),
          ticket("tk2"),
        ],
      }),
    );
    expect(decision?.ticketIds).toEqual(["tk2"]);
  });

  it("un billet annulé par l'équipe, l'argent gardé, se rend avec les autres", () => {
    const decision = RefundDecision.forEventCancellation(
      input({
        tickets: [ticket("tk1", { state: "cancelled", cancellationReason: "cancelled_by_team" })],
      }),
    );
    expect(decision?.ticketIds).toEqual(["tk1"]);
  });

  it("plus rien à rendre (tout entré ou tout rendu) : aucune décision", () => {
    expect(
      RefundDecision.forEventCancellation(input({ tickets: [ticket("tk1", { state: "used" })] })),
    ).toBeNull();
    expect(
      RefundDecision.forEventCancellation(
        input({ purchase: { ...input().purchase, wholeRefunded: true } }),
      ),
    ).toBeNull();
  });

  it("une commande remboursée à la main est refusée", () => {
    expect(() =>
      RefundDecision.forEventCancellation(
        input({ purchase: { ...input().purchase, state: "refunded_by_hand" } }),
      ),
    ).toThrow(PurchaseNotRefundableError);
  });
});
