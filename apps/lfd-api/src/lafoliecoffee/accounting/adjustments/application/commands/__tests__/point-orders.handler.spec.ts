import { OpenStopOrdersReader } from "../../../../../../delivery/channels/commerce/index.js";
import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { CompanyNamesReader } from "../../../../domain/ports/company-names.reader.js";
import { InvoicingFloorReader } from "../../../../domain/ports/invoicing-floor.reader.js";
import { BillingFollowsReader } from "../../../../domain/ports/monthly-invoicing.reader.js";
import type { BillingFollow } from "../../../../domain/ports/statement-billing.reader.js";
import { frozenOrder } from "../../../../domain/services/__tests__/collection-fixtures.js";
import type { InvoiceableOrder } from "../../../../domain/services/monthly-invoicing.js";
import {
  PointageBatchInvalidError,
  PointageRefusedError,
} from "../../../domain/errors/pointage-errors.js";
import type { OrdersPointedEvent } from "../../../domain/events/pointage.events.js";
import { PointableOrdersReader } from "../../../domain/ports/pointable-orders.reader.js";
import { MemoryPointages, StepRowsLock, type Steps } from "../../__tests__/pointage-doubles.js";
import { PointOrdersCommand } from "../point-orders.command.js";
import { FixedPendingProposals } from "../../../../application/commands/__tests__/monthly-invoice-doubles.js";
import { PointOrdersHandler } from "../point-orders.handler.js";

/** Instants comparés entre eux seulement, jamais au mur. */
const NOW = new Date(1_900_000_000_000);
const PLACED = new Date(NOW.getTime() - 10 * 86_400_000);
const CLOSES_AT = new Date(NOW.getTime() + 86_400_000).toISOString();

function bon(id: string, overrides: Partial<InvoiceableOrder> = {}): InvoiceableOrder {
  return {
    orderId: id,
    orderNumber: `ORD-${id}`,
    companyId: "c_port",
    placedAt: PLACED,
    receivedOn: "2026-03-03",
    billedCompanyId: null,
    frozen: frozenOrder(`ORD-${id}`, PLACED),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: null,
    ...overrides,
  };
}

class FixedPointable extends PointableOrdersReader {
  orders: InvoiceableOrder[] = [];
  constructor(private readonly steps: Steps) {
    super();
  }
  amongIds(ids: readonly string[]): Promise<readonly InvoiceableOrder[]> {
    this.steps.log.push(`read:orders:${ids.join(",")}`);
    return Promise.resolve(this.orders.filter((order) => ids.includes(order.orderId)));
  }
}

class NoFollows extends BillingFollowsReader {
  follows: BillingFollow[] = [];
  billingFollowsOf(): Promise<readonly BillingFollow[]> {
    return Promise.resolve(this.follows);
  }
}

class OneName extends CompanyNamesReader {
  companyNames(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(ids.filter((id) => id === "c_port").map((id) => [id, "Port"])));
  }
}

class FixedOpenStops extends OpenStopOrdersReader {
  ids: string[] = [];
  orderIdsServedBetween(): Promise<readonly string[]> {
    return Promise.resolve(this.ids);
  }
}

class Floor extends InvoicingFloorReader {
  floor(): Promise<Date | null> {
    return Promise.resolve(PLACED);
  }
}

function harness() {
  const steps: Steps = { log: [] };
  const pointable = new FixedPointable(steps);
  const pointages = new MemoryPointages(steps);
  const stops = new FixedOpenStops();
  const events = new RecordingPublisher();
  const handler = new PointOrdersHandler(
    pointable,
    new NoFollows(),
    new OneName(),
    stops,
    new Floor(),
    pointages,
    new FixedPendingProposals(),
    new StepRowsLock(steps),
    events,
    inMemoryIntents(),
    new FixedIdGenerator("pt"),
    new FixedClock(NOW),
    new DirectUnitOfWork(),
  );
  let key = 0;
  const point = (orderIds: readonly string[], payer = "c_port") => {
    key += 1;
    return handler.execute(
      new PointOrdersCommand(
        payer,
        CLOSES_AT,
        orderIds,
        "  vu  ",
        "fiche-compta",
        `k${String(key)}`,
      ),
    );
  };
  return { steps, pointable, pointages, stops, events, point };
}

describe("PointOrders — pointer des bons d'un payeur", () => {
  it("verrouille les lignes du lot AVANT de les relire, puis pointe, et journalise un fait", async () => {
    const h = harness();
    h.pointable.orders = [bon("1"), bon("2")];

    await h.point(["2", "1"]);

    expect(h.steps.log).toEqual([
      "lock:rows:2,1",
      "read:orders:2,1",
      "read:pointages:2,1",
      "add:pointages:1,2",
    ]);
    expect(h.pointages.liveOrderIds()).toEqual(["1", "2"]);
    expect(h.pointages.rows[0]?.toSnapshot()).toMatchObject({
      pointedByStaffId: "fiche-compta",
      pointedAt: NOW,
      note: "vu",
      orderReference: "ORD-1",
    });
    expect(h.events.factTypes()).toEqual(["order_pointage.pointed"]);
    const fact = (h.events.traced[0] as OrdersPointedEvent).journalFact();
    expect(fact).toMatchObject({ subjectId: "c_port", payload: { orders: ["ORD-1", "ORD-2"] } });
  });

  it("refuse le lot EN ENTIER si un bon a un écart, en nommant chaque fautif", async () => {
    const h = harness();
    h.pointable.orders = [bon("1"), bon("2", { settlement: "unsettled" })];
    h.stops.ids = ["1"];

    const refusal = h.point(["1", "2", "3"]);

    await expect(refusal).rejects.toThrow(PointageRefusedError);
    await expect(h.point(["1", "2", "3"])).rejects.toThrow(
      /ORD-1 \(un arrêt.*ORD-2 \(remis, solde non posé.*la commande 3 n'est dans aucune facture/su,
    );
    expect(h.pointages.rows).toEqual([]);
    expect(h.events.traced).toEqual([]);
  });

  it("refuse un bon facturé à un autre client que celui de la ligne", async () => {
    const h = harness();
    h.pointable.orders = [bon("1", { billedCompanyId: "c_other" })];

    await expect(h.point(["1"])).rejects.toThrow(/facturé à un autre client/u);
  });

  it("ignore un bon déjà pointé, sans erreur ni second fait", async () => {
    const h = harness();
    h.pointable.orders = [bon("1"), bon("2")];
    h.pointages.seed("1", PLACED);

    await h.point(["1", "2"]);

    expect(h.pointages.rows.map((row) => row.orderId)).toEqual(["1", "2"]);
    const fact = (h.events.traced[0] as OrdersPointedEvent).journalFact();
    expect(fact.payload["orders"]).toEqual(["ORD-2"]);
  });

  it("tout déjà pointé : rien n'est écrit ni journalisé", async () => {
    const h = harness();
    h.pointable.orders = [bon("1")];
    h.pointages.seed("1", PLACED);

    await h.point(["1"]);

    expect(h.events.traced).toEqual([]);
  });

  it("refuse un lot vide avant tout verrou", async () => {
    const h = harness();

    await expect(h.point([])).rejects.toThrow(PointageBatchInvalidError);
    expect(h.steps.log).toEqual([]);
  });
});
