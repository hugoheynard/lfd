import {
  InvalidTicketError,
  SessionStartedError,
  TicketAlreadyUsedError,
} from "../ticket-errors.js";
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

describe("Ticket — l'entrée à la porte", () => {
  const ENTERED = new Date("2026-03-20T21:12:00.000Z");

  it("valide → entré, à l'heure du serveur, une seule fois", () => {
    const ticket = Ticket.issueForRegistration(input());
    expect(ticket.markEntered(ENTERED, "p1")).toBe("admitted");
    expect(ticket.snapshot()).toMatchObject({
      state: "used",
      firstEntryAt: ENTERED,
      firstEntryPassage: "p1",
      cancelledAt: null,
    });
    expect(ticket.markEntered(NOW, "p2")).toBe("duplicate");
    expect(ticket.snapshot()).toMatchObject({ firstEntryAt: ENTERED, firstEntryPassage: "p1" });
  });

  it("un billet annulé qui passe est classé `cancelled`, sans changer d'état", () => {
    const ticket = Ticket.issueForRegistration(input());
    ticket.returnByHolder(NOW, STARTS);
    expect(ticket.markEntered(ENTERED, "p1")).toBe("cancelled");
    expect(ticket.snapshot()).toMatchObject({ state: "cancelled", firstEntryAt: null });
  });

  it("un billet entré ne se rend plus, ne s'annule plus, et reste entré si la soirée s'annule", () => {
    const ticket = Ticket.issueForRegistration(input());
    ticket.markEntered(ENTERED, "p1");
    expect(() => ticket.returnByHolder(NOW, STARTS)).toThrow(TicketAlreadyUsedError);
    expect(() => ticket.cancelByTeam(NOW, "Doublon", STARTS)).toThrow(TicketAlreadyUsedError);
    expect(ticket.cancelWithEvent(NOW)).toBe(false);
    expect(ticket.snapshot().state).toBe("used");
  });

  it("le refus dit le cas et le geste au personnel", () => {
    expect(new TicketAlreadyUsedError().message).toBe(
      "Ce billet a déjà servi à l'entrée : il ne se rend plus.",
    );
  });

  it("relu, un billet entré sans heure reste lisible ; une heure d'entrée hors `used` est refusée", () => {
    const issued = Ticket.issueForRegistration(input()).snapshot();
    expect(Ticket.restore({ ...issued, state: "used" }).isUsed).toBe(true);
    expect(() =>
      Ticket.restore({ ...issued, firstEntryAt: ENTERED, firstEntryPassage: "p1" }),
    ).toThrow(InvalidTicketError);
    expect(() =>
      Ticket.restore({ ...issued, state: "used", firstEntryAt: ENTERED, firstEntryPassage: null }),
    ).toThrow(InvalidTicketError);
  });
});
