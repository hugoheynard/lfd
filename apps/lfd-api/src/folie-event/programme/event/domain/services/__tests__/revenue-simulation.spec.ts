import { DEFAULT_PAYMENT } from "../../entities/event-payment.js";
import type { TicketType } from "../../entities/ticket-type-list.js";
import { VatRate } from "../../value-objects/vat-rate.js";
import { simulateRevenue } from "../revenue-simulation.js";

// Les dates ne se comparent qu'entre elles et à NOW, passé en argument : aucune horloge.
const NOW = new Date("2026-06-01T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

const session = (id: string, capacity: number) => ({
  id,
  doorsAt: NOW,
  startsAt: NOW,
  endsAt: NOW,
  capacity,
});
const type = (over: Partial<TicketType>): TicketType => ({
  id: "t1",
  name: { fr: "Plein" },
  priceCents: 1500,
  quota: null,
  maxPerOrder: 6,
  salesOpenAt: null,
  salesCloseAt: null,
  vatRate: null,
  floorCents: null,
  ceilingCents: null,
  hidden: false,
  steps: [],
  ...over,
});

describe("simulateRevenue — si tout se vend (plan-e4, § 5.5)", () => {
  it("vend chaque place au prix que l'échelle lui donne", () => {
    const steps = [{ id: "s1", fromRank: 101, fromAt: null, priceCents: 2000, manualBy: null }];
    const [plein] = simulateRevenue(
      {
        sessions: [session("a", 100), session("b", 50)],
        ticketTypes: [type({ steps })],
        payment: { ...DEFAULT_PAYMENT, vatRate: VatRate.of(5.5, "Événement") },
      },
      NOW,
    );
    expect(plein).toMatchObject({
      seats: 150,
      revenueCents: 100 * 1500 + 50 * 2000,
      slices: [
        { count: 100, priceCents: 1500, rule: "base" },
        { count: 50, priceCents: 2000, rule: "step:s1" },
      ],
    });
    expect(plein?.vatRate?.percent).toBe(5.5);
  });

  it("s'arrête au quota du tarif, et lit les marches datées à l'instant donné", () => {
    const later = new Date(NOW.getTime() + 2 * DAY);
    const steps = [{ id: "d1", fromRank: null, fromAt: later, priceCents: 1800, manualBy: null }];
    const input = {
      sessions: [session("a", 100)],
      ticketTypes: [type({ quota: 10, steps })],
      payment: DEFAULT_PAYMENT,
    };
    expect(simulateRevenue(input, NOW)[0]?.revenueCents).toBe(10 * 1500);
    expect(simulateRevenue(input, later)[0]?.revenueCents).toBe(10 * 1800);
  });

  it("ne vend rien sans séance", () => {
    const [plein] = simulateRevenue(
      { sessions: [], ticketTypes: [type({})], payment: DEFAULT_PAYMENT },
      NOW,
    );
    expect(plein).toMatchObject({ seats: 0, revenueCents: 0, slices: [], vatRate: null });
  });
});
