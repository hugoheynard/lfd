import { InvalidTicketError } from "../ticket-errors.js";
import { seatReturnsOf } from "../returned-seats.js";
import { Ticket, type OfferedTicketInput, type TicketSnapshot } from "../ticket.js";

// Les dates sont le sujet et ne se comparent qu'entre elles.
const ISSUED = new Date("2026-03-01T10:00:00.000Z");
const NOW = new Date("2026-03-05T10:00:00.000Z");
const STARTS = new Date("2026-03-20T21:00:00.000Z");
const AFTER_START = new Date("2026-03-20T22:00:00.000Z");

function offered(over: Partial<OfferedTicketInput> = {}): OfferedTicketInput {
  return {
    id: "tk1",
    code: "ABCD2345",
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    offerId: "o1",
    holderName: "Ana",
    holderEmail: "ana@example.fr",
    print: {
      legalEntityName: "Les Arcs SAS",
      eventTitle: { fr: "Années 80" },
      startsAt: STARTS,
      venueName: "La Terrasse",
      ticketTypeName: { fr: "Carré VIP" },
      priceCents: 4500,
      mention: "invitation",
    },
    issuedAt: ISSUED,
    ...over,
  };
}

describe("Ticket — un billet offert", () => {
  it("naît valide, émis par son offre et non par une inscription, au prix de son tarif", () => {
    expect(Ticket.issueAsOffer(offered()).snapshot()).toMatchObject({
      state: "valid",
      offerId: "o1",
      registrationId: null,
      print: { priceCents: 4500, mention: "invitation" },
    });
  });

  it.each([
    ["la mention « gratuit »", offered({ print: { ...offered().print, mention: "free" } })],
    ["un prix négatif", offered({ print: { ...offered().print, priceCents: -1 } })],
    ["un prix non entier", offered({ print: { ...offered().print, priceCents: 12.5 } })],
  ])("refuse %s", (_case, given) => {
    expect(() => Ticket.issueAsOffer(given)).toThrow(InvalidTicketError);
  });

  it("relu, un billet émis par une inscription ET une offre, ou par aucune, est refusé", () => {
    const snapshot = Ticket.issueAsOffer(offered()).snapshot();
    expect(() => Ticket.restore({ ...snapshot, registrationId: "r1" })).toThrow(InvalidTicketError);
    expect(() => Ticket.restore({ ...snapshot, offerId: null })).toThrow(InvalidTicketError);
  });

  it("relu, un billet réémis d'une offre porte son offre racine et désigne le billet d'avant", () => {
    const snapshot = Ticket.issueAsOffer(offered()).snapshot();
    const reissued = Ticket.restore({
      ...snapshot,
      id: "tk2",
      offerId: null,
      reissuedOfferId: snapshot.offerId,
      reissuedFrom: "tk1",
    });
    expect(reissued.reissuedFrom).toBe("tk1");
    expect(reissued.registrationId).toBeNull();
  });

  it("relu, une offre racine sans billet d'avant est refusée", () => {
    const snapshot = Ticket.issueAsOffer(offered()).snapshot();
    expect(() =>
      Ticket.restore({ ...snapshot, offerId: null, reissuedOfferId: snapshot.offerId }),
    ).toThrow(InvalidTicketError);
  });

  it("relu, un réémis qui garde l'offre, ou qui se désigne lui-même, est refusé", () => {
    const snapshot = Ticket.issueAsOffer(offered()).snapshot();
    expect(() => Ticket.restore({ ...snapshot, id: "tk2", reissuedFrom: "tk1" })).toThrow(
      InvalidTicketError,
    );
    expect(() => Ticket.restore({ ...snapshot, offerId: null, reissuedFrom: "tk1" })).toThrow(
      InvalidTicketError,
    );
  });
});

describe("Ticket — l'équipe annule", () => {
  it("avant la séance : annulé avec son motif, la place revient", () => {
    const ticket = Ticket.issueAsOffer(offered());
    expect(ticket.cancelByTeam(NOW, "  Doublon  ", STARTS)).toEqual({
      seatReturns: true,
      note: "Doublon",
    });
    expect(ticket.snapshot()).toMatchObject({
      state: "cancelled",
      cancelledAt: NOW,
      cancellationReason: "cancelled_by_team",
      cancellationNote: "Doublon",
    });
  });

  it("la séance commencée : permis, mais la place ne revient pas à la vente", () => {
    const ticket = Ticket.issueAsOffer(offered());
    expect(ticket.cancelByTeam(AFTER_START, "Exclu", STARTS)).toEqual({
      seatReturns: false,
      note: "Exclu",
    });
    expect(ticket.isValid).toBe(false);
  });

  it("refait, ne fait rien", () => {
    const ticket = Ticket.issueAsOffer(offered());
    ticket.cancelByTeam(NOW, "Doublon", STARTS);
    expect(ticket.cancelByTeam(NOW, "Autre", STARTS)).toBeNull();
    expect(ticket.snapshot().cancellationNote).toBe("Doublon");
  });

  it.each([
    ["vide", "   "],
    ["trop long", "x".repeat(501)],
  ])("refuse un motif %s, sans rien changer", (_case, note) => {
    const ticket = Ticket.issueAsOffer(offered());
    expect(() => ticket.cancelByTeam(NOW, note, STARTS)).toThrow(InvalidTicketError);
    expect(ticket.isValid).toBe(true);
  });
});

describe("Ticket — la soirée est annulée", () => {
  it("annule un billet valide, sans note ; refait, ne fait rien", () => {
    const ticket = Ticket.issueAsOffer(offered());
    expect(ticket.cancelWithEvent(NOW)).toBe(true);
    expect(ticket.snapshot()).toMatchObject({
      cancellationReason: "event_cancelled",
      cancellationNote: null,
    });
    expect(ticket.cancelWithEvent(NOW)).toBe(false);
  });
});

describe("seatReturnsOf — les places que rendent des billets annulés", () => {
  const of = (id: string, sessionId: string, ticketTypeId: string): TicketSnapshot =>
    Ticket.issueAsOffer(offered({ id, sessionId, ticketTypeId })).snapshot();

  it("une remise par séance, ses tarifs comptés, rangées par séance", () => {
    const returns = seatReturnsOf([
      of("a", "s2", "t1"),
      of("b", "s1", "t2"),
      of("c", "s1", "t1"),
      of("d", "s1", "t2"),
    ]);
    expect(returns.map(({ sessionId, lines, total }) => ({ sessionId, lines, total }))).toEqual([
      {
        sessionId: "s1",
        lines: [
          { ticketTypeId: "t1", count: 1 },
          { ticketTypeId: "t2", count: 2 },
        ],
        total: 3,
      },
      { sessionId: "s2", lines: [{ ticketTypeId: "t1", count: 1 }], total: 1 },
    ]);
  });

  it("aucun billet, aucune remise", () => {
    expect(seatReturnsOf([])).toEqual([]);
  });
});
