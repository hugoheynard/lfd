import { bookingsOf, type SeatableTicket } from "../session-bookings.js";

const ticket = (id: string, over: Partial<SeatableTicket> = {}): SeatableTicket => ({
  id,
  origin: { kind: "purchase", id: "p1" },
  holderName: "Dupont",
  attendeeName: null,
  attendeeRev: 0,
  ticketTypeId: "dinner",
  ...over,
});

describe("les réservations d'une séance", () => {
  it("réunit les billets d'une commande ; l'acheteur nomme la réservation, pas le convive", () => {
    expect(
      bookingsOf([ticket("t1", { attendeeName: "Marie", attendeeRev: 2 }), ticket("t2")]),
    ).toEqual([
      {
        ref: "purchase:p1",
        name: "Dupont",
        guests: [
          { ref: "t1", name: "Marie", categoryId: "dinner", personRev: 2 },
          { ref: "t2", name: null, categoryId: "dinner", personRev: 0 },
        ],
      },
    ]);
  });

  it("ne confond pas une commande, une inscription et une offre du même identifiant", () => {
    const refs = bookingsOf([
      ticket("t1", { origin: { kind: "offer", id: "x" } }),
      ticket("t2", { origin: { kind: "purchase", id: "x" } }),
      ticket("t3", { origin: { kind: "registration", id: "x" } }),
      ticket("t4", { origin: { kind: "offer", id: "x" } }),
    ]).map(({ ref, guests }) => [ref, guests.length]);
    expect(refs).toEqual([
      ["offer:x", 2],
      ["purchase:x", 1],
      ["registration:x", 1],
    ]);
  });
});
