import type { OpenSession } from "../../../../programme/channels/index.js";
import {
  openSession,
  TICKET_TYPE,
} from "../../../registration/application/__tests__/registration-doubles.js";
import type { SeatHold } from "../../../selection/domain/seat-hold.js";
import {
  claimsOfHolds,
  missingSessions,
  soldLinesOf,
  ticketsOfPurchase,
} from "../purchase-tickets.js";
import { Purchase } from "../purchase.js";

// Les dates ne se comparent qu'entre elles.
const AT = new Date("2026-03-01T10:00:00.000Z");

const PURCHASE = Purchase.open({
  id: "p1",
  selection: {
    id: "sel1",
    legalEntityId: "arcs",
    eventId: "e1",
    email: "ana@example.fr",
    name: "Ana",
    terms: null,
  },
  totalCents: 5000,
  cardAccount: "lfc-stripe",
  at: AT,
}).snapshot();

function hold(over: Partial<SeatHold>): SeatHold {
  return {
    id: "h1",
    sessionId: "s1",
    ticketTypeId: "t1",
    count: 2,
    unitPriceCents: 1500,
    vatRatePercent: 5.5,
    priceRule: "base",
    floorCents: null,
    state: "paying",
    heldAt: AT,
    releasedAt: null,
    ...over,
  };
}

const SESSION: OpenSession = openSession({
  ticketTypes: [{ ...TICKET_TYPE, priceCents: 2000, quota: 50 }],
});

describe("Les billets d'une commande (plan-e4 § 5.4, § 5.5)", () => {
  it("un billet par place, au prix et au taux figés de sa garde — jamais au prix du moment", () => {
    let n = 0;
    const tickets = ticketsOfPurchase({
      purchase: PURCHASE,
      holds: [hold({}), hold({ id: "h2", count: 1, unitPriceCents: 1800, priceRule: "step:x" })],
      sessions: new Map([["s1", SESSION]]),
      legalEntityName: "Les Arcs SAS",
      at: AT,
      nextId: () => `tk${String((n += 1))}`,
      nextCode: () => "ABCD2345",
    });
    expect(tickets.map((ticket) => ticket.snapshot().print.priceCents)).toEqual([1500, 1500, 1800]);
    expect(tickets.every((ticket) => ticket.snapshot().print.mention === "paid")).toBe(true);
    expect(tickets.every((ticket) => ticket.purchaseId === "p1")).toBe(true);
  });

  it("sait qu'une séance ou un tarif a quitté le programme", () => {
    expect(missingSessions([hold({})], new Map([["s1", SESSION]]))).toBe(false);
    expect(missingSessions([hold({})], new Map())).toBe(true);
    expect(missingSessions([hold({ ticketTypeId: "gone" })], new Map([["s1", SESSION]]))).toBe(
      true,
    );
  });

  it("compte les places payées par tarif, rangées par identifiant", () => {
    expect(
      soldLinesOf([hold({ ticketTypeId: "t2", count: 1 }), hold({}), hold({ id: "h3", count: 3 })]),
    ).toEqual([
      { ticketTypeId: "t1", count: 5 },
      { ticketTypeId: "t2", count: 1 },
    ]);
  });

  it("reprend une prise par séance, avec la capacité et les quotas du moment", () => {
    const [claim] = claimsOfHolds(
      PURCHASE,
      [hold({}), hold({ id: "h2", count: 1 })],
      new Map([["s1", SESSION]]),
    );
    expect(claim).toMatchObject({ sessionId: "s1", capacity: 10, total: 3 });
    expect(claim?.lines).toEqual([{ ticketTypeId: "t1", count: 3, quota: 50 }]);
  });
});
