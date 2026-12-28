import type { ResaleSettings } from "../../../../programme/channels/index.js";
import { TicketAlreadyUsedError } from "../../../tickets/domain/ticket-errors.js";
import { Ticket } from "../../../tickets/domain/ticket.js";
import {
  InvalidResalePriceError,
  ResaleClosedError,
  TicketNotResellableError,
} from "../resale-errors.js";
import { ResaleListing, type ListingInput } from "../resale-listing.js";
import { sellablePriceOf, sellerReceives, type ListingTerms } from "../resale-terms.js";

const HOUR_MS = 3_600_000;
const NOW = new Date("2030-01-10T12:00:00.000Z");
const DOORS = new Date(NOW.getTime() + 48 * HOUR_MS);
const PAID = 1_500;
const PAID_PRICE: ResaleSettings = {
  price: "paid",
  opens: "sold_out",
  closesMinutesBefore: 120,
  feeCents: 0,
};
const FREE_PRICE: ResaleSettings = { ...PAID_PRICE, price: "seller" };

function paid(priceCents = PAID): Ticket {
  return Ticket.issueForPurchase({
    id: "tk2",
    code: "ABCD2342",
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
      startsAt: DOORS,
      venueName: null,
      ticketTypeName: { fr: "Entrée" },
      priceCents,
      vatRatePercent: 5.5,
      mention: "paid",
    },
    issuedAt: NOW,
  });
}

function open(over: Partial<ListingInput> = {}): ResaleListing {
  return ResaleListing.open({
    id: "l1",
    ticket: paid(),
    askedCents: null,
    settings: PAID_PRICE,
    type: { hidden: false, vatRatePercent: 5.5 },
    doorsAt: DOORS,
    at: NOW,
    ...over,
  });
}

describe("ResaleListing — mettre en vente (plan-e6, § 6.2)", () => {
  it("fige la règle, les frais et ce que la carte a payé, sans toucher au billet", () => {
    const ticket = paid();
    const listing = open({ ticket, settings: { ...PAID_PRICE, feeCents: 200 } });
    expect(listing.snapshot()).toMatchObject({
      ticketId: "tk2",
      purchaseId: "p1",
      price: "paid",
      askedCents: null,
      paidCents: PAID,
      feeCents: 200,
      state: "listed",
      settledAt: null,
    });
    expect(ticket.isValid).toBe(true);
  });

  it("se reprend une fois ; tranchée, elle ne change plus", () => {
    const listing = open();
    expect(listing.withdraw(NOW)).toBe(true);
    expect(listing.withdraw(NOW)).toBe(false);
    expect(listing.close(NOW)).toBe(false);
    expect(listing.snapshot()).toMatchObject({ state: "withdrawn", settledAt: NOW });
  });

  it("ouverte jusqu'à deux heures avant les portes, fermée à la seconde dite", () => {
    const closes = new Date(DOORS.getTime() - 2 * HOUR_MS);
    expect(() => open({ at: new Date(closes.getTime() - 1) })).not.toThrow();
    expect(() => open({ at: closes })).toThrow(ResaleClosedError);
  });

  it("fermée par l'équipe, ou la séance disparue : refusée", () => {
    expect(() => open({ settings: { ...PAID_PRICE, price: null } })).toThrow(ResaleClosedError);
    expect(() => open({ doorsAt: null })).toThrow(ResaleClosedError);
  });

  it("entré, annulé, gratuit, reçu de quelqu'un, d'un tarif caché ou sans taux : refusé", () => {
    const used = paid();
    used.markEntered(NOW, "p1");
    expect(() => open({ ticket: used })).toThrow(TicketAlreadyUsedError);
    const cancelled = paid();
    cancelled.cancelWithEvent(NOW);
    const received = paid().transferTo(
      {
        id: "tk3",
        code: "ABCD2343",
        transferId: "tr1",
        recipient: { name: "Paul", email: "paul@example.fr" },
      },
      NOW,
    );
    if (received === null) {
      throw new RangeError("la scène veut un billet donné");
    }
    for (const over of [
      { ticket: cancelled },
      { ticket: paid(0) },
      { ticket: received },
      { type: { hidden: true, vatRatePercent: 5.5 } },
      { type: { hidden: false, vatRatePercent: null } },
    ]) {
      expect(() => open(over)).toThrow(TicketNotResellableError);
    }
  });

  it("des frais qui mangent tout le prix payé : refusé, le vendeur ne recevrait rien", () => {
    expect(() => open({ settings: { ...PAID_PRICE, feeCents: PAID } })).toThrow(/Les frais/u);
    expect(() => open({ settings: { ...PAID_PRICE, feeCents: PAID - 1 } })).not.toThrow();
  });
});

describe("ResaleListing — le prix du vendeur", () => {
  const ask = (askedCents: number | null, feeCents = 0) =>
    open({ settings: { ...FREE_PRICE, feeCents }, askedCents });

  it("jusqu'au prix payé, jamais au-dessus", () => {
    expect(ask(PAID).snapshot().askedCents).toBe(PAID);
    expect(() => ask(PAID + 1)).toThrow(InvalidResalePriceError);
  });

  it("manquant, à virgule, nul, ou mangé par les frais : refusé", () => {
    for (const asked of [null, 999.5, 0, -100]) {
      expect(() => ask(asked)).toThrow(InvalidResalePriceError);
    }
    expect(() => ask(300, 300)).toThrow(/il ne vous resterait rien/u);
    expect(() => ask(1_000, 300)).not.toThrow();
  });

  it("un prix envoyé alors que l'organisateur le fixe : refusé, l'écran est périmé", () => {
    expect(() => open({ askedCents: 1_000 })).toThrow(/rechargez la page/u);
  });

  it("la même annonce se reconnaît ; un autre prix ou d'autres frais, non", () => {
    expect(ask(1_000).isSameAs(ask(1_000))).toBe(true);
    expect(ask(1_000).isSameAs(ask(1_100))).toBe(false);
    expect(ask(1_000).isSameAs(ask(1_000, 100))).toBe(false);
  });
});

describe("sellerReceives — ce que le vendeur reçoit", () => {
  it.each([
    ["vendu plus cher : pas plus que le prix payé", 3_500, 0, 2_000],
    ["vendu moins cher : ce que paie l'acheteur", 1_200, 0, 1_200],
    ["les frais se retirent", 2_000, 150, 1_850],
    ["un prix tombé sous les frais", 100, 150, -50],
  ])("%s", (_case, saleCents, feeCents, expected) => {
    expect(sellerReceives({ paidCents: 2_000, feeCents }, saleCents)).toBe(expected);
  });
});

describe("ResaleListing.sell — le billet est payé par un autre", () => {
  it("fige le prix payé et ce qui est dû au vendeur, une seule fois", () => {
    const listing = open({ settings: { ...PAID_PRICE, feeCents: 200 } });
    expect(listing.sell(3_500, "p2", NOW)).toEqual({
      soldCents: 3_500,
      dueCents: 1_300,
      purchaseId: "p2",
    });
    expect(listing.snapshot()).toMatchObject({ state: "sold", settledAt: NOW });
    expect(() => listing.sell(3_500, "p3", NOW)).toThrow(InvalidResalePriceError);
    expect(listing.withdraw(NOW)).toBe(false);
  });

  it("retirée, ou à un prix qui ne laisse rien au vendeur : refusé", () => {
    const withdrawn = open();
    withdrawn.withdraw(NOW);
    expect(() => withdrawn.sell(PAID, "p2", NOW)).toThrow(InvalidResalePriceError);
    const listing = open({ settings: { ...PAID_PRICE, feeCents: 200 } });
    expect(() => listing.sell(200, "p2", NOW)).toThrow(InvalidResalePriceError);
  });
});

describe("sellablePriceOf — ce que la page montre et que la garde prend", () => {
  const terms: ListingTerms = {
    price: "current",
    askedCents: null,
    paidCents: PAID,
    feeCents: 200,
  };
  const type = { currentCents: 3_500, vatRatePercent: 5.5 };

  it("le prix du moment, celui du vendeur, ou celui qu'il a payé", () => {
    expect(sellablePriceOf(terms, type)).toBe(3_500);
    expect(sellablePriceOf({ ...terms, price: "seller", askedCents: 1_000 }, type)).toBe(1_000);
    expect(sellablePriceOf({ ...terms, price: "paid" }, type)).toBe(PAID);
  });

  it("un prix du moment tombé sous les frais, gratuit, ou sans taux : pas proposée", () => {
    expect(sellablePriceOf(terms, { ...type, currentCents: 200 })).toBeNull();
    expect(sellablePriceOf(terms, { ...type, currentCents: 0 })).toBeNull();
    expect(sellablePriceOf(terms, { ...type, vatRatePercent: null })).toBeNull();
  });
});
