import { TicketAlreadyUsedError } from "../../../tickets/domain/ticket-errors.js";
import { RefundWish, type RefundWishSnapshot, type WishedTicket } from "../refund-wish.js";
import {
  BuyerRefundNotOfferedError,
  BuyerRefundWindowClosedError,
  InvalidRefundWishError,
  RefundWishForUnpaidTicketError,
  RefundWishTicketClosedError,
} from "../refund-wish-errors.js";

const HOUR_MS = 3_600_000;
// Les dates ne sont comparées qu'entre elles : le domaine ne lit aucune horloge.
const STARTS = new Date("2026-03-20T21:00:00.000Z");
const hoursBefore = (hours: number) => new Date(STARTS.getTime() - hours * HOUR_MS);

const TICKET: WishedTicket = {
  id: "tk1",
  purchaseId: "p1",
  legalEntityId: "arcs",
  eventId: "e1",
  state: "valid",
  refunded: false,
  rescheduled: false,
  reissued: false,
  purchaseClosed: false,
};

function ask(over: Partial<WishedTicket> = {}, hours: number | null = 48, at = hoursBefore(72)) {
  return RefundWish.ask({
    id: "rw1",
    ticket: { ...TICKET, ...over },
    hoursBefore: hours,
    startsAt: STARTS,
    at,
  });
}

describe("RefundWish — l'acheteur demande (plan-e5 § 12.5)", () => {
  it("dans le délai : une demande en attente, sur le billet et sa commande", () => {
    expect(ask().snapshot()).toMatchObject({
      ticketId: "tk1",
      purchaseId: "p1",
      eventId: "e1",
      reason: "buyer_request",
      state: "pending",
      requestedAt: hoursBefore(72),
      settledAt: null,
    });
  });

  it("le délai se juge à la demande : à l'heure limite, c'est trop tard", () => {
    expect(() => ask({}, 48, hoursBefore(48))).toThrow(BuyerRefundWindowClosedError);
    expect(() => ask({}, 0, STARTS)).toThrow(BuyerRefundWindowClosedError);
    expect(ask({}, 0, hoursBefore(1)).isPending).toBe(true);
  });

  it("refuse sans délai d'événement, un billet gratuit, entré, annulé ou déjà remboursé", () => {
    expect(() => ask({}, null)).toThrow(BuyerRefundNotOfferedError);
    expect(() => ask({ purchaseId: null })).toThrow(RefundWishForUnpaidTicketError);
    expect(() => ask({ state: "used" })).toThrow(TicketAlreadyUsedError);
    expect(() => ask({ state: "cancelled" })).toThrow(RefundWishTicketClosedError);
    expect(() => ask({ refunded: true })).toThrow(RefundWishTicketClosedError);
    expect(() => ask({ purchaseClosed: true })).toThrow(RefundWishTicketClosedError);
  });
});

describe("RefundWish — après un report, jusqu'à la veille (plan-e5 § 6.3, q5)", () => {
  // La séance commence le 20 mars à 22 h, heure de Paris : la veille finit le 19 à minuit,
  // soit 22 heures avant le début.
  const EVE_CLOSES = hoursBefore(22);

  it("un billet réémis se rend jusqu'à la veille, même sans délai d'événement", () => {
    const wish = ask({ reissued: true }, null, hoursBefore(23));
    expect(wish.snapshot().reason).toBe("rescheduled_refund");
    expect(wish.reason).toBe("rescheduled_refund");
  });

  it("le jour même, la demande après report est fermée : le délai de l'événement reprend", () => {
    expect(() => ask({ reissued: true }, null, EVE_CLOSES)).toThrow(BuyerRefundNotOfferedError);
    expect(ask({ reissued: true }, 0, EVE_CLOSES).snapshot().reason).toBe("buyer_request");
    expect(() => ask({ reissued: true }, 48, EVE_CLOSES)).toThrow(BuyerRefundWindowClosedError);
  });

  it("un billet d'origine reste au délai de l'événement", () => {
    expect(ask({}, 48).snapshot().reason).toBe("buyer_request");
  });
});

describe("RefundWish — la validation la tranche", () => {
  it("un billet reporté depuis la demande la fait tomber : son réémis tient l'argent", () => {
    const rescheduled = { ...TICKET, state: "cancelled" as const, rescheduled: true };
    expect(RefundWish.verdictOf(rescheduled, STARTS, hoursBefore(1))).toBe("session_rescheduled");
  });

  it("jugée sur le billet : entré, déjà remboursé, séance commencée la font tomber", () => {
    const before = hoursBefore(1);
    expect(RefundWish.verdictOf(TICKET, STARTS, before)).toBe("grant");
    expect(RefundWish.verdictOf({ ...TICKET, state: "used" }, STARTS, before)).toBe("ticket_used");
    expect(RefundWish.verdictOf({ ...TICKET, refunded: true }, STARTS, before)).toBe(
      "ticket_refunded",
    );
    expect(RefundWish.verdictOf({ ...TICKET, purchaseClosed: true }, STARTS, before)).toBe(
      "ticket_refunded",
    );
    expect(RefundWish.verdictOf(TICKET, STARTS, STARTS)).toBe("session_started");
  });

  it("un billet annulé par l'équipe, l'argent gardé, s'accorde encore", () => {
    expect(RefundWish.verdictOf({ ...TICKET, state: "cancelled" }, STARTS, hoursBefore(1))).toBe(
      "grant",
    );
  });

  it("accordée ou tombée une fois, elle ne change plus", () => {
    const wish = ask();
    wish.grant("rd1", "staff-1", hoursBefore(24));
    expect(wish.snapshot()).toMatchObject({
      state: "granted",
      decisionId: "rd1",
      settledBy: "staff-1",
    });
    expect(() => wish.lapse("ticket_used", "staff-1", hoursBefore(24))).toThrow(
      InvalidRefundWishError,
    );

    const lapsed = ask();
    lapsed.lapse("session_started", "staff-1", STARTS);
    expect(lapsed.snapshot()).toMatchObject({ state: "lapsed", lapseReason: "session_started" });
    expect(() => lapsed.grant("rd1", "staff-1", STARTS)).toThrow(InvalidRefundWishError);
  });

  it("relue incohérente (accordée sans décision), elle est refusée", () => {
    const row: RefundWishSnapshot = {
      ...ask().snapshot(),
      state: "granted",
      settledAt: STARTS,
      settledBy: "staff-1",
    };
    expect(() => RefundWish.restore(row)).toThrow(InvalidRefundWishError);
  });
});
