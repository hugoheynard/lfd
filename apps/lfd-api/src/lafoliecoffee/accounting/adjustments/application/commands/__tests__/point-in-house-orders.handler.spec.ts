import { OpenStopOrdersReader } from "../../../../../../delivery/channels/commerce/index.js";
import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { FixedPendingProposals } from "../../../../application/commands/__tests__/monthly-invoice-doubles.js";
import { CompanyNamesReader } from "../../../../domain/ports/company-names.reader.js";
import {
  InHouseMonthInvalidError,
  InHousePointageRefusedError,
  InHouseRestaurantNotFoundError,
} from "../../../domain/errors/in-house-pointage-errors.js";
import { PointageBatchInvalidError } from "../../../domain/errors/pointage-errors.js";
import type { InHouseOrdersPointedEvent } from "../../../domain/events/in-house-pointage.events.js";
import {
  InHouseOrdersReader,
  type InHouseOrder,
} from "../../../domain/ports/in-house-orders.reader.js";
import { MemoryPointages, StepRowsLock, type Steps } from "../../__tests__/pointage-doubles.js";
import { PointInHouseOrdersCommand } from "../point-in-house-orders.command.js";
import { PointInHouseOrdersHandler } from "../point-in-house-orders.handler.js";

/** Instants comparés entre eux seulement, jamais au mur. */
const NOW = new Date(1_900_000_000_000);
/** Le mois du geste ; les jours de service y tombent, sans rapport avec l'horloge. */
const MONTH = "2026-03";

function interne(id: string, overrides: Partial<InHouseOrder> = {}): InHouseOrder {
  return {
    orderId: id,
    orderNumber: `ORD-${id}`,
    companyId: "c_resto",
    restaurantCompanyId: "c_resto",
    servedOn: "2026-03-10",
    receivedOn: "2026-03-10",
    offeredValueCents: 4_200,
    offeredVatCents: 220,
    offeredVatShares: [{ rate: 5.5, amountCents: 220 }],
    ...overrides,
  };
}

class FixedInHouse extends InHouseOrdersReader {
  orders: InHouseOrder[] = [];
  constructor(private readonly steps: Steps) {
    super();
  }
  servedBetween(fromDay: string, toDay: string): Promise<readonly InHouseOrder[]> {
    this.steps.log.push(`read:in-house:${fromDay}..${toDay}`);
    return Promise.resolve(this.orders);
  }
}

class RestaurantName extends CompanyNamesReader {
  companyNames(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(ids.filter((id) => id === "c_resto").map((id) => [id, "Le Resto"])),
    );
  }
}

class FixedOpenStops extends OpenStopOrdersReader {
  ids: string[] = [];
  readonly asked: string[] = [];
  orderIdsServedBetween(from: string, to: string): Promise<readonly string[]> {
    this.asked.push(`${from}..${to}`);
    return Promise.resolve(this.ids);
  }
}

function harness() {
  const steps: Steps = { log: [] };
  const inHouse = new FixedInHouse(steps);
  const pointages = new MemoryPointages(steps);
  const stops = new FixedOpenStops();
  const proposals = new FixedPendingProposals();
  const events = new RecordingPublisher();
  const handler = new PointInHouseOrdersHandler(
    inHouse,
    new RestaurantName(),
    stops,
    pointages,
    proposals,
    new StepRowsLock(steps),
    events,
    inMemoryIntents(),
    new FixedIdGenerator("pt"),
    new FixedClock(NOW),
    new DirectUnitOfWork(),
  );
  let key = 0;
  const point = (orderIds: readonly string[], restaurant = "c_resto", month = MONTH) => {
    key += 1;
    return handler.execute(
      new PointInHouseOrdersCommand(
        restaurant,
        month,
        orderIds,
        "  vu  ",
        "fiche-compta",
        `k${String(key)}`,
      ),
    );
  };
  return { steps, inHouse, pointages, stops, proposals, events, point };
}

describe("PointInHouseOrders — pointer les commandes d'un restaurant", () => {
  it("verrouille le lot AVANT de relire le mois, puis pointe et journalise un fait", async () => {
    const h = harness();
    h.inHouse.orders = [interne("1"), interne("2")];

    await h.point(["2", "1"]);

    expect(h.steps.log).toEqual([
      "lock:rows:2,1",
      "read:in-house:2026-03-01..2026-04-01",
      "read:pointages:2,1",
      "add:pointages:2,1",
    ]);
    expect(h.stops.asked).toEqual(["2026-03-01..2026-04-01"]);
    expect(h.pointages.rows[0]?.toSnapshot()).toMatchObject({
      pointedByStaffId: "fiche-compta",
      pointedAt: NOW,
      note: "vu",
      orderReference: "ORD-2",
    });
    expect(h.events.factTypes()).toEqual(["in_house_orders.pointed"]);
    const fact = (h.events.traced[0] as InHouseOrdersPointedEvent).journalFact();
    expect(fact).toMatchObject({
      subjectType: "company",
      subjectId: "c_resto",
      payload: { subjectLabel: "Le Resto", month: MONTH, orders: ["ORD-2", "ORD-1"], note: "vu" },
    });
  });

  it("refuse le lot EN ENTIER, en nommant chaque fautive", async () => {
    const h = harness();
    h.inHouse.orders = [
      interne("1"),
      interne("2", { receivedOn: null }),
      interne("3", { restaurantCompanyId: "c_autre" }),
      interne("4"),
      interne("5"),
    ];
    h.stops.ids = ["4"];
    h.proposals.pending.set("5", NOW);

    await expect(h.point(["1", "2", "3", "4", "5", "x"])).rejects.toThrow(
      /5 commande\(s\).*ORD-2 \(aucune date de livraison.*ORD-3 \(commande d'un autre restaurant\).*ORD-4 \(un arrêt.*ORD-5 \(un rattrapage proposé.*la commande x n'est pas une commande interne/su,
    );
    expect(h.pointages.rows).toEqual([]);
    expect(h.events.traced).toEqual([]);
  });

  it("refuse une interne servie dans un autre mois", async () => {
    const h = harness();
    h.inHouse.orders = [interne("1", { servedOn: "2026-02-27" })];

    await expect(h.point(["1"])).rejects.toThrow(InHousePointageRefusedError);
  });

  it("ignore une interne déjà pointée, sans second fait", async () => {
    const h = harness();
    h.inHouse.orders = [interne("1"), interne("2")];
    h.pointages.seed("1", NOW);

    await h.point(["1", "2"]);

    const fact = (h.events.traced[0] as InHouseOrdersPointedEvent).journalFact();
    expect(fact.payload["orders"]).toEqual(["ORD-2"]);
  });

  it("tout déjà pointé : rien n'est écrit ni journalisé", async () => {
    const h = harness();
    h.inHouse.orders = [interne("1")];
    h.pointages.seed("1", NOW);

    await h.point(["1"]);

    expect(h.events.traced).toEqual([]);
  });

  it("refuse un restaurant inconnu avant toute transaction", async () => {
    const h = harness();
    h.inHouse.orders = [interne("1")];

    await expect(h.point(["1"], "c_inconnu")).rejects.toThrow(InHouseRestaurantNotFoundError);
    expect(h.steps.log).toEqual([]);
  });

  it("refuse un lot vide ou un mois mal écrit avant tout verrou", async () => {
    const h = harness();

    await expect(h.point([])).rejects.toThrow(PointageBatchInvalidError);
    await expect(h.point(["1"], "c_resto", "2026-3")).rejects.toThrow(InHouseMonthInvalidError);
    expect(h.steps.log).toEqual([]);
  });
});
