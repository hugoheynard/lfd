import { OrdersOnRoundReader } from "../../../../../delivery/channels/commerce/index.js";
import { PendingProposalsReader } from "../../../adjustments/domain/ports/pending-proposals.reader.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  UnconfirmedDeliveriesReader,
  type UnconfirmedDelivery,
} from "../../../domain/ports/unconfirmed-deliveries.reader.js";
import { ListUnconfirmedDeliveriesHandler } from "../list-unconfirmed-deliveries.handler.js";

class AskedReader extends UnconfirmedDeliveriesReader {
  readonly asked: string[] = [];
  rows: UnconfirmedDelivery[] = [];
  servedBefore(day: string): Promise<readonly UnconfirmedDelivery[]> {
    this.asked.push(day);
    return Promise.resolve(this.rows);
  }
}

class Rounds extends OrdersOnRoundReader {
  readonly asked: (readonly string[])[] = [];
  constructor(private readonly onRound: readonly string[] = []) {
    super();
  }
  everOnRound(orderIds: readonly string[]): Promise<ReadonlySet<string>> {
    this.asked.push(orderIds);
    return Promise.resolve(new Set(orderIds.filter((id) => this.onRound.includes(id))));
  }
}

class Pending extends PendingProposalsReader {
  constructor(private readonly pending: ReadonlyMap<string, Date> = new Map()) {
    super();
  }
  pendingAmong(orderIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    return Promise.resolve(new Map([...this.pending].filter(([id]) => orderIds.includes(id))));
  }
}

function row(overrides: Partial<UnconfirmedDelivery>): UnconfirmedDelivery {
  return {
    orderId: "o1",
    orderNumber: "ORD-1",
    companyId: "c1",
    companyName: "Hôtel",
    companyTradeName: "",
    serviceDay: "2026-10-31",
    fulfillmentMethod: "delivery",
    totalHtCents: 1000,
    placedAt: new Date("2026-10-30T08:00:00.000Z"),
    billedCompanyId: null,
    awaitingRemainder: false,
    remainderPlannedOn: null,
    ...overrides,
  };
}

describe("ListUnconfirmedDeliveries — les bons à constater (lot ZL)", () => {
  it("prend les bons jusqu'à aujourd'hui inclus, au jour de PARIS : à 00h30 le 1er novembre, le 1er est compris", async () => {
    const reader = new AskedReader();
    reader.rows = [
      {
        orderId: "o1",
        orderNumber: "ORD-1",
        companyId: "c1",
        companyName: "Hôtel",
        companyTradeName: "",
        serviceDay: "2026-10-31",
        fulfillmentMethod: "delivery",
        totalHtCents: 1000,
        placedAt: new Date("2026-10-30T08:00:00.000Z"),
        billedCompanyId: null,
        awaitingRemainder: false,
        remainderPlannedOn: null,
      },
    ];
    const handler = new ListUnconfirmedDeliveriesHandler(
      reader,
      new FixedClock(new Date("2026-10-31T23:30:00.000Z")),
      new Rounds(),
      new Pending(),
    );

    const view = await handler.execute();

    expect(reader.asked).toEqual(["2026-11-02"]);
    expect(view.before).toBe("2026-11-02");
    expect(view.orders.map((order) => order.orderNumber)).toEqual(["ORD-1"]);
    // La passation et le payeur figé servent au tri par période, pas à l'écran.
    expect(Object.keys(view.orders[0] ?? {})).not.toContain("placedAt");
  });

  it("dit de chaque livraison si elle a déjà été sur une tournée, sans demander pour un retrait", async () => {
    const reader = new AskedReader();
    reader.rows = [
      row({ orderId: "on", orderNumber: "ORD-ON" }),
      row({ orderId: "off", orderNumber: "ORD-OFF" }),
      row({ orderId: "pick", orderNumber: "ORD-PICK", fulfillmentMethod: "pickup" }),
    ];
    const rounds = new Rounds(["on"]);
    const handler = new ListUnconfirmedDeliveriesHandler(
      reader,
      new FixedClock(new Date("2026-10-31T23:30:00.000Z")),
      rounds,
      new Pending(),
    );

    const view = await handler.execute();

    expect(rounds.asked).toEqual([["on", "off"]]);
    expect(view.orders.map((order) => [order.orderNumber, order.everOnRound])).toEqual([
      ["ORD-ON", true],
      ["ORD-OFF", false],
      ["ORD-PICK", false],
    ]);
  });

  it("dit l'instant d'un rattrapage proposé qui attend, et rien sur les autres lignes", async () => {
    const reader = new AskedReader();
    reader.rows = [row({ orderId: "waits", orderNumber: "ORD-W" }), row({ orderId: "free" })];
    const proposedAt = new Date("2026-10-31T09:00:00.000Z");
    const handler = new ListUnconfirmedDeliveriesHandler(
      reader,
      new FixedClock(new Date("2026-10-31T23:30:00.000Z")),
      new Rounds(),
      new Pending(new Map([["waits", proposedAt]])),
    );

    const view = await handler.execute();

    expect(view.orders.map((order) => order.proposalPendingSince)).toEqual([
      proposedAt.toISOString(),
      null,
    ]);
  });
});
