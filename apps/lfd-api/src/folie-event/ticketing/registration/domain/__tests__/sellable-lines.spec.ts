import { InvalidRegistrationError, RegistrationClosedError } from "../registration-errors.js";
import { sellableLines, type SaleFacts, type SaleTicketType } from "../sale-opening.js";

// Les dates sont le sujet et ne se comparent qu'entre elles : l'horloge est un paramètre.
const NOW = new Date("2026-03-01T10:00:00.000Z");
const AFTER = new Date("2026-03-02T10:00:00.000Z");

const PAID: SaleTicketType = {
  id: "t1",
  priceCents: 1500,
  quota: null,
  maxPerOrder: 4,
  salesOpenAt: null,
  salesCloseAt: null,
  hidden: false,
};

function sale(type: Partial<SaleTicketType> = {}, over: Partial<SaleFacts> = {}): SaleFacts {
  return {
    status: "published",
    opensAt: null,
    session: { startsAt: AFTER },
    soldOut: false,
    salesEndAt: over.session?.startsAt ?? AFTER,
    ticketTypes: [{ ...PAID, ...type }],
    ...over,
  };
}

const TWO = [{ ticketTypeId: "t1", count: 2 }];

describe("sellableLines — une séance ouverte à la sélection (plan-e4, § 5.2)", () => {
  it("admet un tarif payant", () => {
    expect(sellableLines(sale(), TWO, NOW)).toEqual([
      { ticketTypeId: "t1", quota: null, count: 2, maxPerOrder: 4 },
    ]);
  });

  it("refuse un tarif caché comme un tarif inconnu : sans code, il n'existe pas", () => {
    expect(() => sellableLines(sale({ hidden: true }), TWO, NOW)).toThrow(InvalidRegistrationError);
  });

  it("garde les refus de l'inscription : fermée, hors fenêtre, plus que le maximum", () => {
    expect(() => sellableLines(sale({}, { status: "paused" }), TWO, NOW)).toThrow(
      RegistrationClosedError,
    );
    expect(() => sellableLines(sale({ salesCloseAt: NOW }), TWO, NOW)).toThrow(
      RegistrationClosedError,
    );
    expect(() => sellableLines(sale(), [{ ticketTypeId: "t1", count: 5 }], NOW)).toThrow(
      InvalidRegistrationError,
    );
  });
});
