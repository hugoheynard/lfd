import {
  InvalidRegistrationError,
  PaidTicketTypeError,
  RegistrationClosedError,
} from "../registration-errors.js";
import {
  assertResaleOpen,
  openLines,
  type SaleFacts,
  type SaleTicketType,
} from "../sale-opening.js";

// Les dates sont le sujet et ne se comparent qu'entre elles : l'horloge est un paramètre.
const NOW = new Date("2026-03-01T10:00:00.000Z");
const BEFORE = new Date("2026-02-28T10:00:00.000Z");
const AFTER = new Date("2026-03-02T10:00:00.000Z");

const FREE: SaleTicketType = {
  id: "t1",
  priceCents: 0,
  quota: 30,
  maxPerOrder: 4,
  salesOpenAt: null,
  salesCloseAt: null,
  hidden: false,
};

function sale(over: Partial<SaleFacts> = {}, type: Partial<SaleTicketType> = {}): SaleFacts {
  return {
    status: "published",
    opensAt: null,
    session: { startsAt: AFTER },
    soldOut: false,
    salesEndAt: over.session?.startsAt ?? AFTER,
    ticketTypes: [{ ...FREE, ...type }],
    ...over,
  };
}

const ONE = [{ ticketTypeId: "t1", count: 2 }];

describe("openLines — une séance ouverte à l'inscription (§ 5.3)", () => {
  it("rend les lignes à prendre, avec le quota et le maximum du tarif", () => {
    expect(openLines(sale(), ONE, NOW)).toEqual([
      { ticketTypeId: "t1", quota: 30, count: 2, maxPerOrder: 4 },
    ]);
  });

  it.each([
    ["suspendue", sale({ status: "paused" }), /suspendues/u],
    ["fermée (brouillon, annulée, archivée)", sale({ status: "closed" }), /fermées/u],
    ["page pas encore ouverte", sale({ opensAt: AFTER }), /pas encore ouvertes/u],
    ["séance commencée", sale({ session: { startsAt: NOW } }), /a commencé/u],
    ["déclarée complète", sale({ soldOut: true }), /est complète/u],
    ["finie", sale({ session: { startsAt: BEFORE }, salesEndAt: NOW }), /est finie/u],
    ["vente pas ouverte", sale({}, { salesOpenAt: AFTER }), /pas encore ouvert/u],
    ["vente close", sale({}, { salesCloseAt: BEFORE }), /closes/u],
  ])("refuse une séance %s, en disant pourquoi", (_case, facts, reason) => {
    expect(() => openLines(facts, ONE, NOW)).toThrow(RegistrationClosedError);
    expect(() => openLines(facts, ONE, NOW)).toThrow(reason);
  });

  it("en cours de route, elle se prend encore si l'événement le permet, à la fenêtre du tarif près", () => {
    const running = { session: { startsAt: BEFORE }, salesEndAt: AFTER };
    expect(openLines(sale(running), ONE, NOW)).toHaveLength(1);
    expect(() => openLines(sale(running, { salesCloseAt: BEFORE }), ONE, NOW)).toThrow(/closes/u);
  });

  it("la revente s'arrête au début, même quand on peut encore venir ; un « complet » l'admet", () => {
    const one = { ticketTypeId: "t1", count: 1 };
    const running = sale({ session: { startsAt: BEFORE }, salesEndAt: AFTER });
    expect(() => assertResaleOpen(running, one, NOW)).toThrow(/a commencé/u);
    expect(() => assertResaleOpen(sale({ soldOut: true }), one, NOW)).not.toThrow();
  });

  it("refuse un tarif payant", () => {
    expect(() => openLines(sale({}, { priceCents: 1500 }), ONE, NOW)).toThrow(PaidTicketTypeError);
  });

  /** Régression : un tarif gratuit caché se prenait par son identifiant, sans le code qui l'ouvre. */
  it("refuse un tarif caché, comme un tarif qui n'existe pas", () => {
    expect(() => openLines(sale({}, { hidden: true }), ONE, NOW)).toThrow(/n'existe pas/u);
  });

  it("refuse un tarif inconnu et plus que le maximum d'un tarif", () => {
    expect(() => openLines(sale(), [{ ticketTypeId: "t9", count: 1 }], NOW)).toThrow(
      InvalidRegistrationError,
    );
    expect(() => openLines(sale(), [{ ticketTypeId: "t1", count: 5 }], NOW)).toThrow(
      /4 places au plus/u,
    );
  });

  it("juge « fermé » avant le tarif : une séance suspendue ne parle pas de prix", () => {
    expect(() => openLines(sale({ status: "paused" }, { priceCents: 1500 }), ONE, NOW)).toThrow(
      RegistrationClosedError,
    );
  });
});
