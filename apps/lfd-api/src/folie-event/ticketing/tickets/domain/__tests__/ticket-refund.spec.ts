import { TicketAlreadyUsedError } from "../ticket-errors.js";
import { Ticket } from "../ticket.js";

// Les dates sont le sujet et ne se comparent qu'entre elles.
const ISSUED = new Date("2026-03-01T10:00:00.000Z");
const BEFORE = new Date("2026-03-05T10:00:00.000Z");
const STARTS = new Date("2026-03-20T21:00:00.000Z");
const AFTER = new Date("2026-03-20T23:00:00.000Z");

function paid(): Ticket {
  return Ticket.issueForPurchase({
    id: "tk1",
    code: "ABCD2345",
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    purchaseId: "p1",
    holderName: "Ana",
    holderEmail: "ana@example.fr",
    print: {
      legalEntityName: "Les Arcs SAS",
      eventTitle: { fr: "Années 80" },
      startsAt: STARTS,
      venueName: "La Terrasse",
      ticketTypeName: { fr: "Plein tarif" },
      priceCents: 1500,
      vatRatePercent: 5.5,
      mention: "paid",
    },
    issuedAt: ISSUED,
  });
}

describe("Ticket.refund — un billet remboursé est un billet annulé (plan-e5 § 6.2)", () => {
  it("annule avec le motif `refunded` ; la place revient avant la séance", () => {
    const ticket = paid();
    expect(ticket.refund(BEFORE, STARTS)).toEqual({ seatReturns: true });
    expect(ticket.snapshot()).toMatchObject({
      state: "cancelled",
      cancelledAt: BEFORE,
      cancellationReason: "refunded",
      cancellationNote: null,
    });
  });

  it("la séance commencée, la place ne revient pas", () => {
    expect(paid().refund(AFTER, STARTS)).toEqual({ seatReturns: false });
  });

  it("déjà annulé : rien ne change, l'argent se rend sans toucher au billet", () => {
    const ticket = paid();
    ticket.cancelByTeam(BEFORE, "Double achat", STARTS);
    expect(ticket.refund(BEFORE, STARTS)).toBeNull();
    expect(ticket.snapshot().cancellationReason).toBe("cancelled_by_team");
  });

  it("refuse un billet entré", () => {
    const ticket = paid();
    ticket.markEntered(BEFORE, "door-1");
    expect(() => ticket.refund(BEFORE, STARTS)).toThrow(TicketAlreadyUsedError);
  });
});
