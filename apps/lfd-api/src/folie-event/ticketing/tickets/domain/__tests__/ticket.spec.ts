import { InvalidTicketError, SessionStartedError } from "../ticket-errors.js";
import { Ticket, type RegisteredTicketInput } from "../ticket.js";

// Les dates sont le sujet et ne se comparent qu'entre elles.
const ISSUED = new Date("2026-03-01T10:00:00.000Z");
const NOW = new Date("2026-03-05T10:00:00.000Z");
const STARTS = new Date("2026-03-20T21:00:00.000Z");

function input(over: Partial<RegisteredTicketInput> = {}): RegisteredTicketInput {
  return {
    id: "tk1",
    code: "ABCD2345",
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    registrationId: "r1",
    holderName: "Ana",
    holderEmail: "ana@example.fr",
    print: {
      legalEntityName: "Les Arcs SAS",
      eventTitle: { fr: "Années 80" },
      startsAt: STARTS,
      venueName: "La Terrasse",
      ticketTypeName: { fr: "Entrée libre" },
      priceCents: 0,
      mention: "free",
    },
    issuedAt: ISSUED,
    ...over,
  };
}

describe("Ticket — un billet", () => {
  it("naît valide, sans annulation", () => {
    expect(Ticket.issueForRegistration(input()).snapshot()).toMatchObject({
      state: "valid",
      cancelledAt: null,
      cancellationReason: null,
    });
  });

  it.each([
    ["un code ambigu (0, O, 1, I, L)", input({ code: "ABCD0OIL" })],
    ["un code trop court", input({ code: "ABC2345" })],
    ["un prix", input({ print: { ...input().print, priceCents: 1500 } })],
    ["la mention « invitation »", input({ print: { ...input().print, mention: "invitation" } })],
  ])("refuse %s pour un billet d'inscription", (_case, given) => {
    expect(() => Ticket.issueForRegistration(given)).toThrow(InvalidTicketError);
  });

  it("se rend avant la séance, une seule fois", () => {
    const ticket = Ticket.issueForRegistration(input());
    expect(ticket.returnByHolder(NOW, STARTS)).toBe(true);
    expect(ticket.snapshot()).toMatchObject({
      state: "cancelled",
      cancelledAt: NOW,
      cancellationReason: "returned_by_holder",
    });
    expect(ticket.returnByHolder(NOW, STARTS)).toBe(false);
  });

  it("ne se rend plus dès le début de la séance", () => {
    const ticket = Ticket.issueForRegistration(input());
    expect(() => ticket.returnByHolder(STARTS, STARTS)).toThrow(SessionStartedError);
    expect(ticket.isValid).toBe(true);
  });
});
