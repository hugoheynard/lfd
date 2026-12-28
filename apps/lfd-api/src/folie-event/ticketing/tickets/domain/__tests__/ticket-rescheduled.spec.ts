import { holderOfTicket } from "../ticket-holder.js";
import { InvalidTicketError } from "../ticket-errors.js";
import { Ticket, type TicketPrint } from "../ticket.js";

// Les dates sont le sujet et ne se comparent qu'entre elles.
const ISSUED = new Date("2026-03-01T10:00:00.000Z");
const NOW = new Date("2026-03-05T10:00:00.000Z");
const STARTS = new Date("2026-03-20T21:00:00.000Z");
const NEW_START = new Date("2026-04-03T20:00:00.000Z");

const PRINT: TicketPrint = {
  legalEntityName: "Les Arcs SAS",
  eventTitle: { fr: "Années 80" },
  startsAt: STARTS,
  venueName: "La Terrasse",
  ticketTypeName: { fr: "Plein tarif" },
  priceCents: 1500,
  vatRatePercent: 5.5,
  mention: "paid",
};

const BASE = {
  code: "ABCD2345",
  legalEntityId: "arcs",
  eventId: "e1",
  sessionId: "s1",
  ticketTypeId: "t1",
  holderName: "Ana",
  holderEmail: "ana@example.fr",
  issuedAt: ISSUED,
};

const TARGET = {
  id: "tk2",
  code: "EFGH2345",
  sessionId: "s9",
  startsAt: NEW_START,
  venueName: "Le Grand Hall",
};

describe("Ticket — reporté à une nouvelle séance (plan-e5, § 6.3)", () => {
  it("l'ancien passe annulé pour report, le neuf le désigne : même porteur, tarif, prix et commande", () => {
    const before = Ticket.issueForPurchase({ ...BASE, id: "tk1", purchaseId: "p1", print: PRINT });

    const after = before.rescheduleTo(TARGET, NOW);

    expect(before.snapshot()).toMatchObject({
      state: "cancelled",
      cancellationReason: "rescheduled",
      cancelledAt: NOW,
      sessionId: "s1",
    });
    expect(after?.snapshot()).toMatchObject({
      id: "tk2",
      code: "EFGH2345",
      state: "valid",
      sessionId: "s9",
      purchaseId: "p1",
      offerId: null,
      reissuedFrom: "tk1",
      reissuedOfferId: null,
      holderEmail: "ana@example.fr",
      issuedAt: NOW,
      cancelledAt: null,
      cancellationReason: null,
      print: { ...PRINT, startsAt: NEW_START, venueName: "Le Grand Hall" },
    });
    expect(Ticket.restore(after?.snapshot() ?? before.snapshot()).isValid).toBe(true);
  });

  it("un billet offert réémis porte son offre racine, pas l'offre : son détenteur reste l'offre", () => {
    const offered = Ticket.issueAsOffer({
      ...BASE,
      id: "tk1",
      offerId: "o1",
      print: { ...PRINT, mention: "invitation", vatRatePercent: null },
    });

    const after = offered.rescheduleTo(TARGET, NOW);
    const again = after?.rescheduleTo({ ...TARGET, id: "tk3", code: "JKMN2345" }, NOW);

    expect(after?.snapshot()).toMatchObject({ offerId: null, reissuedOfferId: "o1" });
    expect(again?.snapshot()).toMatchObject({ reissuedFrom: "tk2", reissuedOfferId: "o1" });
    const snapshot = again?.snapshot();
    expect(snapshot === undefined ? null : holderOfTicket(snapshot)).toEqual({
      kind: "offer",
      id: "o1",
    });
  });

  it("un billet d'inscription garde son inscription", () => {
    const registered = Ticket.issueForRegistration({
      ...BASE,
      id: "tk1",
      registrationId: "r1",
      print: { ...PRINT, priceCents: 0, vatRatePercent: null, mention: "free" },
    });
    expect(registered.rescheduleTo(TARGET, NOW)?.snapshot().registrationId).toBe("r1");
  });

  it("un billet qui n'est plus valide ne se réémet pas ; un code mal formé est refusé", () => {
    const entered = Ticket.issueForPurchase({ ...BASE, id: "tk1", purchaseId: "p1", print: PRINT });
    entered.markEntered(NOW, "door-1");
    expect(entered.rescheduleTo(TARGET, NOW)).toBeNull();
    expect(entered.isUsed).toBe(true);

    const valid = Ticket.issueForPurchase({ ...BASE, id: "tk1", purchaseId: "p1", print: PRINT });
    expect(() => valid.rescheduleTo({ ...TARGET, code: "0" }, NOW)).toThrow(InvalidTicketError);
    expect(valid.isValid).toBe(true);
  });
});
