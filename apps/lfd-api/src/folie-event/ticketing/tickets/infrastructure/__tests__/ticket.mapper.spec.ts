import { Prisma, type FolieEventTicket } from "../../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../../platform/database/json-columns.js";
import { Ticket } from "../../domain/ticket.js";
import { ticketRowOf, ticketSnapshotOf } from "../ticket.mapper.js";

// Les dates ne se comparent qu'entre elles : aucune n'est jugée à l'horloge.
const ISSUED = new Date("2026-03-01T10:00:00.000Z");
const CANCELLED = new Date("2026-03-05T10:00:00.000Z");
const STARTS = new Date("2026-03-20T21:00:00.000Z");

function row(over: Partial<FolieEventTicket> = {}): FolieEventTicket {
  return {
    id: "tk1",
    code: "ABCD2345",
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    registrationId: null,
    offerId: null,
    purchaseId: "pu1",
    reissuedFrom: null,
    reissuedOfferId: null,
    transferId: null,
    holderName: "Ana",
    holderEmail: "ana@example.fr",
    attendeeName: null,
    attendeeEmail: null,
    attendeeRev: 0,
    guestLinkRev: 0,
    printLegalEntityName: "Les Arcs SAS",
    printEventTitle: { fr: "Années 80" },
    printStartsAt: STARTS,
    printVenueName: "La Terrasse",
    printTicketTypeName: { fr: "Plein tarif" },
    printPriceCents: 1500,
    printVatRatePercent: new Prisma.Decimal("5.50"),
    printMention: "paid",
    state: "valid",
    issuedAt: ISSUED,
    cancelledAt: null,
    cancellationReason: null,
    cancellationNote: null,
    doorRev: 1n,
    firstEntryAt: null,
    firstEntryPassage: null,
    ...over,
  };
}

/** Le report se lit avant de s'écrire (plan-e5 § 6.3) : l'API d'avant le geste ne doit pas rendre 500. */
describe("ticket.mapper — un billet reporté et son réémis", () => {
  it("relit le motif « reporté » sur l'ancien billet", () => {
    const snapshot = ticketSnapshotOf(
      row({ state: "cancelled", cancelledAt: CANCELLED, cancellationReason: "rescheduled" }),
    );
    expect(Ticket.restore(snapshot).snapshot().cancellationReason).toBe("rescheduled");
  });

  it("relit le réémis d'une commande, qui garde sa commande et désigne l'ancien", () => {
    const snapshot = ticketSnapshotOf(row({ id: "tk2", code: "EFGH2345", reissuedFrom: "tk1" }));
    expect(Ticket.restore(snapshot).reissuedFrom).toBe("tk1");
    expect(ticketRowOf(snapshot)).toMatchObject({ reissuedFrom: "tk1", purchaseId: "pu1" });
  });

  it("relit le réémis d'une offre, porté par son offre racine", () => {
    const snapshot = ticketSnapshotOf(
      row({
        id: "tk2",
        purchaseId: null,
        reissuedFrom: "tk1",
        reissuedOfferId: "of1",
        printMention: "invitation",
        printVatRatePercent: null,
      }),
    );
    expect(Ticket.restore(snapshot).snapshot()).toMatchObject({
      registrationId: null,
      offerId: null,
      purchaseId: null,
      reissuedFrom: "tk1",
      reissuedOfferId: "of1",
    });
  });

  it("refuse un motif inconnu", () => {
    expect(() =>
      ticketSnapshotOf(
        row({ state: "cancelled", cancelledAt: CANCELLED, cancellationReason: "moved" }),
      ),
    ).toThrow(CorruptedRecordError);
  });
});
