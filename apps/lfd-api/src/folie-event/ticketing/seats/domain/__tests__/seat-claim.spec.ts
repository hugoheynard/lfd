import { SeatClaim, SeatReturn } from "../seat-claim.js";
import { InvalidSeatClaimError } from "../seat-errors.js";

const CLAIM = { legalEntityId: "arcs", eventId: "e1", sessionId: "s1", capacity: 50 };

describe("SeatClaim", () => {
  it("range les tarifs par identifiant et compte toutes les places de la séance", () => {
    const claim = SeatClaim.of({
      ...CLAIM,
      lines: [
        { ticketTypeId: "t9", quota: null, count: 2 },
        { ticketTypeId: "t1", quota: 10, count: 3 },
      ],
    });
    expect(claim.lines.map(({ ticketTypeId }) => ticketTypeId)).toEqual(["t1", "t9"]);
    expect(claim.total).toBe(5);
  });

  it.each([
    ["aucune place", []],
    ["une quantité nulle", [{ ticketTypeId: "t1", quota: null, count: 0 }]],
    ["une quantité non entière", [{ ticketTypeId: "t1", quota: null, count: 1.5 }]],
    [
      "un tarif répété",
      [
        { ticketTypeId: "t1", quota: null, count: 1 },
        { ticketTypeId: "t1", quota: null, count: 1 },
      ],
    ],
    ["un quota négatif", [{ ticketTypeId: "t1", quota: -1, count: 1 }]],
  ])("refuse %s", (_case, lines) => {
    expect(() => SeatClaim.of({ ...CLAIM, lines })).toThrow(InvalidSeatClaimError);
  });

  it("refuse une capacité qui n'est pas un nombre entier de places", () => {
    const lines = [{ ticketTypeId: "t1", quota: null, count: 1 }];
    expect(() => SeatClaim.of({ ...CLAIM, capacity: -1, lines })).toThrow(InvalidSeatClaimError);
    expect(() => SeatClaim.of({ ...CLAIM, capacity: 2.5, lines })).toThrow(InvalidSeatClaimError);
  });
});

describe("SeatReturn", () => {
  it("range et compte comme une prise, et refuse de ne rien rendre", () => {
    const returned = SeatReturn.of({
      legalEntityId: "arcs",
      sessionId: "s1",
      lines: [
        { ticketTypeId: "b", count: 1 },
        { ticketTypeId: "a", count: 2 },
      ],
    });
    expect(returned.lines.map(({ ticketTypeId }) => ticketTypeId)).toEqual(["a", "b"]);
    expect(returned.total).toBe(3);
    expect(() => SeatReturn.of({ legalEntityId: "arcs", sessionId: "s1", lines: [] })).toThrow(
      InvalidSeatClaimError,
    );
  });
});

describe("SeatReturn — les places payées rendues (plan-e4, § 5.5)", () => {
  it("sont comprises dans les places rendues", () => {
    expect(
      SeatReturn.of({
        legalEntityId: "arcs",
        sessionId: "s1",
        lines: [{ ticketTypeId: "t1", count: 2, paid: 1 }],
      }).lines,
    ).toEqual([{ ticketTypeId: "t1", count: 2, paid: 1 }]);
    expect(() =>
      SeatReturn.of({
        legalEntityId: "arcs",
        sessionId: "s1",
        lines: [{ ticketTypeId: "t1", count: 1, paid: 2 }],
      }),
    ).toThrow(InvalidSeatClaimError);
  });
});
