import { VatRate } from "../../../../programme/channels/index.js";
import {
  openSession,
  TICKET_TYPE,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { pricedSeatsOf } from "../hold-pricing.js";

// Les dates ne se comparent qu'entre elles.
const NOW = new Date("2026-03-01T10:00:00.000Z");
const LATER = new Date("2026-03-05T10:00:00.000Z");

const PAID = {
  ...TICKET_TYPE,
  id: "t2",
  priceCents: 1500,
  maxPerOrder: 6,
  steps: [
    { id: "m1", fromRank: 101, fromAt: null, priceCents: 2000, manualBy: null },
    { id: "m2", fromRank: null, fromAt: LATER, priceCents: 2500, manualBy: null },
  ],
};

function line(ticketTypeId: string, count: number) {
  return { ticketTypeId, count, quota: null, maxPerOrder: 6 };
}

describe("pricedSeatsOf", () => {
  it("coupe une prise à cheval sur une marche : les places d'avant au prix bas", () => {
    const open = openSession({ ticketTypes: [PAID] });
    expect(pricedSeatsOf(open, [line("t2", 3)], new Map([["t2", 98]]), NOW)).toEqual([
      {
        ticketTypeId: "t2",
        count: 2,
        unitPriceCents: 1500,
        vatRatePercent: null,
        priceRule: "base",
        floorCents: null,
      },
      {
        ticketTypeId: "t2",
        count: 1,
        unitPriceCents: 2000,
        vatRatePercent: null,
        priceRule: "step:m1",
        floorCents: null,
      },
    ]);
  });

  it("lit le rang déjà atteint, pas zéro, et la marche datée à l'instant donné", () => {
    const open = openSession({ ticketTypes: [PAID] });
    expect(pricedSeatsOf(open, [line("t2", 1)], new Map([["t2", 150]]), NOW)[0]?.priceRule).toBe(
      "step:m1",
    );
    expect(pricedSeatsOf(open, [line("t2", 1)], new Map(), LATER)[0]?.unitPriceCents).toBe(2500);
  });

  it("fige le taux résolu : celui du tarif, sinon celui de l'événement", () => {
    const eventRate = VatRate.of(5.5, "test");
    const open = openSession({
      ticketTypes: [PAID, { ...PAID, id: "t3", vatRate: VatRate.of(20, "test") }],
      payment: { vatRate: eventRate, holdMinutes: 10, latePaymentPolicy: "refund" },
    });
    const priced = pricedSeatsOf(open, [line("t2", 1), line("t3", 1)], new Map(), NOW);
    expect(priced.map(({ vatRatePercent }) => vatRatePercent)).toEqual([5.5, 20]);
  });

  it("garde un tarif gratuit à zéro, sans taux", () => {
    const priced = pricedSeatsOf(openSession(), [line("t1", 2)], new Map(), NOW);
    expect(priced).toEqual([
      {
        ticketTypeId: "t1",
        count: 2,
        unitPriceCents: 0,
        vatRatePercent: null,
        priceRule: "base",
        floorCents: null,
      },
    ]);
  });

  it("fige le plancher du tarif avec le prix : aucun code ne descendra sous lui", () => {
    const open = openSession({ ticketTypes: [{ ...PAID, floorCents: 1200 }] });
    const priced = pricedSeatsOf(open, [line("t2", 1)], new Map(), NOW);
    expect(priced.map(({ floorCents }) => floorCents)).toEqual([1200]);
  });
});
