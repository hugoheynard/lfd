import { InvalidOfferError, OfferQuotaReachedError } from "../offer-errors.js";
import { assertWithinOfferQuota } from "../offer-quota.js";
import { OfferRecipient, offerRecipients, ticketCountOf } from "../offer-recipient.js";
import { offerReason, TicketOffer, type TicketOfferSnapshot } from "../ticket-offer.js";

// La date n'est que recopiée : rien ne la compare à l'horloge.
const AT = new Date("2026-03-01T10:00:00.000Z");

const ANA = {
  name: "  Ana   Lopez ",
  email: " Ana@Example.FR ",
  language: "fr",
  count: 2,
} as const;

function offer(over: Partial<TicketOfferSnapshot> = {}): TicketOfferSnapshot {
  return {
    id: "o1",
    legalEntityId: "arcs",
    eventId: "e1",
    reason: "press",
    note: " Journal local ",
    offeredBy: "staff-1",
    language: "fr",
    valueCents: 0,
    offeredAt: AT,
    ...over,
  };
}

describe("OfferRecipient — à qui l'on offre", () => {
  it("range le nom et l'adresse comme ceux d'un inscrit", () => {
    expect(OfferRecipient.of(ANA)).toMatchObject({
      name: "Ana Lopez",
      email: "ana@example.fr",
      language: "fr",
      count: 2,
    });
  });

  it.each([
    ["une adresse illisible", { ...ANA, email: "ana@" }],
    ["un nom vide", { ...ANA, name: "  " }],
    ["aucun billet", { ...ANA, count: 0 }],
    ["un nombre non entier", { ...ANA, count: 1.5 }],
  ])("refuse %s", (_case, given) => {
    expect(() => OfferRecipient.of(given)).toThrow(InvalidOfferError);
  });

  it("une liste vide est refusée ; une liste compte tous ses billets", () => {
    expect(() => offerRecipients([])).toThrow(InvalidOfferError);
    const list = offerRecipients([ANA, { ...ANA, email: "bob@example.fr", count: 3 }]);
    expect(ticketCountOf(list)).toBe(5);
  });

  it("une liste est refusée entière si une seule personne est mal décrite", () => {
    expect(() => offerRecipients([ANA, { ...ANA, email: "faux" }])).toThrow(InvalidOfferError);
  });
});

describe("TicketOffer — l'offre d'un billet", () => {
  it("garde le motif, la note sans ses blancs, qui offre et la valeur, même nulle", () => {
    expect(TicketOffer.make(offer()).snapshot()).toMatchObject({
      reason: "press",
      note: "Journal local",
      offeredBy: "staff-1",
      valueCents: 0,
    });
  });

  it.each([
    ["une note trop longue", offer({ note: "x".repeat(501) })],
    ["une valeur négative", offer({ valueCents: -100 })],
    ["une valeur non entière", offer({ valueCents: 12.5 })],
  ])("refuse %s", (_case, given) => {
    expect(() => TicketOffer.make(given)).toThrow(InvalidOfferError);
  });

  it("un motif hors de la liste est refusé", () => {
    expect(offerReason("artist")).toBe("artist");
    expect(() => offerReason("friend")).toThrow(InvalidOfferError);
  });
});

describe("assertWithinOfferQuota — le quota d'offerts d'un événement", () => {
  it("sans quota, tout passe", () => {
    expect(() => assertWithinOfferQuota(null, 1_000, 50)).not.toThrow();
  });

  it("jusqu'au quota, il passe ; au-delà, refus nommé", () => {
    expect(() => assertWithinOfferQuota(10, 7, 3)).not.toThrow();
    expect(() => assertWithinOfferQuota(10, 7, 4)).toThrow(OfferQuotaReachedError);
  });

  it("le refus dit le quota, ce qui est offert, ce qui reste et ce qui est demandé", () => {
    expect(() => assertWithinOfferQuota(10, 7, 4)).toThrow(
      "Le quota de cet événement est de 10 billets offerts, 7 le sont déjà : il en reste 3, et vous en offrez 4.",
    );
  });
});
