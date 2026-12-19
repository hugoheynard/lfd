import { seatReturnsOf } from "../returned-seats.js";
import { InvalidTicketError, PaidTicketNotReturnableError } from "../ticket-errors.js";
import { Ticket, type PurchasedTicketInput } from "../ticket.js";

// Les dates sont le sujet et ne se comparent qu'entre elles.
const ISSUED = new Date("2026-03-01T10:00:00.000Z");
const NOW = new Date("2026-03-05T10:00:00.000Z");
const STARTS = new Date("2026-03-20T21:00:00.000Z");

function purchased(over: Partial<PurchasedTicketInput> = {}): PurchasedTicketInput {
  return {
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
    ...over,
  };
}

describe("Ticket — un billet payé (plan-e4 § 5.4)", () => {
  it("naît valide, émis par sa commande seule, au prix et au taux de sa garde", () => {
    expect(Ticket.issueForPurchase(purchased()).snapshot()).toMatchObject({
      state: "valid",
      purchaseId: "p1",
      registrationId: null,
      offerId: null,
      print: { priceCents: 1500, vatRatePercent: 5.5, mention: "paid" },
    });
  });

  it.each([
    [
      "la mention « invitation »",
      purchased({ print: { ...purchased().print, mention: "invitation" } }),
    ],
    [
      "un prix payé sans taux",
      purchased({ print: { ...purchased().print, vatRatePercent: null } }),
    ],
    ["un prix négatif", purchased({ print: { ...purchased().print, priceCents: -1 } })],
  ])("refuse %s", (_case, given) => {
    expect(() => Ticket.issueForPurchase(given)).toThrow(InvalidTicketError);
  });

  it("relu, un billet émis par une commande ET une inscription est refusé", () => {
    const snapshot = Ticket.issueForPurchase(purchased()).snapshot();
    expect(() => Ticket.restore({ ...snapshot, registrationId: "r1" })).toThrow(InvalidTicketError);
    expect(() => Ticket.restore({ ...snapshot, purchaseId: null })).toThrow(InvalidTicketError);
    // Réémis au report, il garde sa commande et désigne le billet d'avant.
    expect(
      Ticket.restore({ ...snapshot, id: "tk2", reissuedFrom: "tk1" }).purchaseId,
    ).not.toBeNull();
  });

  /** § 13 point 3 : rendu en ligne, la place se revendrait et l'argent resterait encaissé. */
  it("ne se rend pas par son porteur", () => {
    const ticket = Ticket.issueForPurchase(purchased());
    expect(() => ticket.returnByHolder(NOW, STARTS)).toThrow(PaidTicketNotReturnableError);
    expect(ticket.isValid).toBe(true);
  });

  it("l'équipe l'annule, et sa place payée sort aussi du rang de l'échelle", () => {
    const ticket = Ticket.issueForPurchase(purchased());
    expect(ticket.cancelByTeam(NOW, "Erreur de séance", STARTS)).toMatchObject({
      seatReturns: true,
    });
    const [returned] = seatReturnsOf([ticket.snapshot()]);
    expect(returned?.lines).toEqual([{ ticketTypeId: "t1", count: 1, paid: 1 }]);
  });
});
