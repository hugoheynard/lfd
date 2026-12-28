import { TicketAlreadyUsedError } from "../../../tickets/domain/ticket-errors.js";
import { refundBlockOf } from "../refund-blocks.js";
import { RefundDecision, type PurchasedTicket, type TeamRefundInput } from "../refund-decision.js";
import {
  InvalidRefundDecisionError,
  RescheduledTicketNotRefundableError,
  PurchaseNotRefundableError,
  RefundTicketNotInPurchaseError,
  TicketAlreadyRefundedError,
} from "../refund-errors.js";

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

function input(over: Partial<TeamRefundInput> = {}): TeamRefundInput {
  return {
    id: "rd1",
    purchase: {
      id: "pu1",
      legalEntityId: "arcs",
      eventId: "e1",
      state: "paid",
      wholeRefunded: false,
    },
    tickets: [ticket("tk1"), ticket("tk2", { priceCents: 1200 }), ticket("tk3")],
    ticketIds: ["tk2"],
    decidedBy: "staff-1",
    at: AT,
    ...over,
  };
}

describe("RefundDecision.decide (plan-e5 § 6.1)", () => {
  it("rend des billets : une ligne par billet, son prix payé et son taux recopiés", () => {
    const decision = RefundDecision.decide(input({ ticketIds: ["tk2", "tk1"] }));
    expect(decision.snapshot()).toMatchObject({
      purchaseId: "pu1",
      legalEntityId: "arcs",
      eventId: "e1",
      reason: "team_gesture",
      scope: "tickets",
      eventCancellationId: null,
      paymentRequestIds: [],
      lines: [
        { ticketId: "tk1", amountCents: 1500, vatRatePercent: 5.5 },
        { ticketId: "tk2", amountCents: 1200, vatRatePercent: 5.5 },
      ],
    });
    expect(decision.amountCents).toBe(2700);
    expect(decision.rendersRemainder).toBe(false);
  });

  it("whole_purchase seulement quand TOUS les billets payés de la commande sont visés", () => {
    expect(RefundDecision.decide(input({ ticketIds: ["tk1", "tk2"] })).snapshot().scope).toBe(
      "tickets",
    );
    expect(
      RefundDecision.decide(input({ ticketIds: ["tk1", "tk2", "tk3"] })).snapshot().scope,
    ).toBe("whole_purchase");
  });

  it("un billet déjà rendu par une décision précédente : la commande ne redevient jamais entière", () => {
    const tickets = [
      ticket("tk1", { refunded: true, state: "cancelled", cancellationReason: "refunded" }),
      ticket("tk2"),
    ];
    expect(RefundDecision.decide(input({ tickets, ticketIds: ["tk2"] })).snapshot().scope).toBe(
      "tickets",
    );
    expect(() => RefundDecision.decide(input({ tickets, ticketIds: ["tk1"] }))).toThrow(
      TicketAlreadyRefundedError,
    );
  });

  it("rend un billet déjà annulé par l'équipe ou avec sa soirée : l'argent restait encaissé", () => {
    const tickets = [
      ticket("tk1", { state: "cancelled", cancellationReason: "cancelled_by_team" }),
      ticket("tk2", { state: "cancelled", cancellationReason: "event_cancelled" }),
    ];
    const decision = RefundDecision.decide(input({ tickets, ticketIds: ["tk1", "tk2"] }));
    expect(decision.snapshot().scope).toBe("whole_purchase");
  });

  it("refuse un billet entré, un billet d'ailleurs, un doublon, et une demande vide", () => {
    const used = [ticket("tk1", { state: "used" })];
    expect(() => RefundDecision.decide(input({ tickets: used, ticketIds: ["tk1"] }))).toThrow(
      TicketAlreadyUsedError,
    );
    expect(() => RefundDecision.decide(input({ ticketIds: ["tk9"] }))).toThrow(
      RefundTicketNotInPurchaseError,
    );
    expect(() => RefundDecision.decide(input({ ticketIds: ["tk1", "tk1"] }))).toThrow(
      InvalidRefundDecisionError,
    );
    expect(() => RefundDecision.decide(input({ ticketIds: [] }))).toThrow(
      PurchaseNotRefundableError,
    );
  });

  it("payée sans place : la commande entière, sans ligne, le reste rendu par payment", () => {
    const purchase = { ...input().purchase, state: "paid_unfulfilled" as const };
    const decision = RefundDecision.decide(input({ purchase, tickets: [], ticketIds: [] }));
    expect(decision.snapshot()).toMatchObject({
      reason: "paid_unfulfilled",
      scope: "whole_purchase",
      lines: [],
    });
    expect(decision.rendersRemainder).toBe(true);
    expect(() =>
      RefundDecision.decide(input({ purchase, tickets: [], ticketIds: ["tk1"] })),
    ).toThrow(InvalidRefundDecisionError);
  });

  it("refuse une commande ouverte, remboursée à la main, remboursée, ou déjà rendue en entier", () => {
    for (const state of ["open", "refunded_by_hand", "refunded"] as const) {
      const purchase = { ...input().purchase, state };
      expect(() => RefundDecision.decide(input({ purchase }))).toThrow(PurchaseNotRefundableError);
    }
    const whole = { ...input().purchase, state: "paid_unfulfilled" as const, wholeRefunded: true };
    expect(() =>
      RefundDecision.decide(input({ purchase: whole, tickets: [], ticketIds: [] })),
    ).toThrow(PurchaseNotRefundableError);
  });

  it("les demandes de payment se posent une fois, avant l'écriture", () => {
    const decision = RefundDecision.decide(input());
    decision.recordRequests(["rq1"]);
    expect(decision.snapshot().paymentRequestIds).toEqual(["rq1"]);
    expect(() => decision.recordRequests(["rq2"])).toThrow(InvalidRefundDecisionError);
  });
});

describe("Un billet reporté (plan-e5 § 6.3)", () => {
  const rescheduled = ticket("tk1", { state: "cancelled", cancellationReason: "rescheduled" });

  it("ne se rend pas : son argent a suivi le billet réémis", () => {
    expect(refundBlockOf(rescheduled)).toBe("rescheduled");
    expect(() =>
      RefundDecision.decide(input({ tickets: [rescheduled, ticket("tk2")], ticketIds: ["tk1"] })),
    ).toThrow(RescheduledTicketNotRefundableError);
  });

  it("le billet réémis de la même commande se rend, et rend la commande entière", () => {
    const decision = RefundDecision.decide(
      input({ tickets: [rescheduled, ticket("tk2")], ticketIds: ["tk2"] }),
    );
    expect(decision.snapshot().scope).toBe("whole_purchase");
  });

  it("à l'annulation de la soirée, la commande se rend en entier sans le billet reporté", () => {
    const decision = RefundDecision.forEventCancellation({
      ...input(),
      tickets: [rescheduled, ticket("tk2")],
      eventCancellationId: "ec1",
    });
    expect(decision?.snapshot()).toMatchObject({
      scope: "whole_purchase",
      lines: [{ ticketId: "tk2" }],
    });
  });
});
