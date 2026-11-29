import { OpenStopOrdersReader } from "../../../../../../delivery/channels/commerce/index.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { FlowRateMeasureMissingError } from "../../../domain/errors/flow-rate-errors.js";
import {
  FlowRateReader,
  type FlowGestureCounts,
  type FlowWeekCounts,
} from "../../../domain/ports/flow-rate.reader.js";
import type { DayWindow } from "../../../domain/services/flow-rate-period.js";
import type { FlowCell } from "../../../domain/services/flow-rate-tally.js";
import { GetFlowRateHandler } from "../get-flow-rate.handler.js";
import { GetFlowRateQuery } from "../get-flow-rate.query.js";

/**
 * Le taux : ce qui est demandé à la livraison et au commerce, et ce que la
 * vue en dit. L'horloge et le jour de mesure sont écrits : les dates sont le
 * sujet, comparées à leur propre fixture.
 *
 * Mercredi 17 juillet 2030 à 0 h 30, heure de Paris — l'UTC dit encore le 16.
 */
const NOW = new Date("2030-07-16T22:30:00.000Z");
const TODAY = "2030-07-17";
/** Lundi 3 juin 2030, 9 h à Paris. */
const MEASURED_FROM = new Date("2030-06-03T07:00:00.000Z");

interface ServedOrder {
  readonly id: string;
  readonly day: string;
  readonly fulfillment: FlowCell["fulfillment"];
  readonly settlement: FlowCell["settlement"];
  readonly handedOver: boolean;
  readonly adjusted: boolean;
}

function within(window: DayWindow, day: string): boolean {
  return day >= window.from && day < window.to;
}

/**
 * Le commerce doublé : il compte, sur ses commandes servies, avec la règle
 * du port — rattrapée d'abord, puis en souffrance si non remise OU à l'arrêt
 * ouvert. C'est cette règle que le handler doit lui confier sans compter deux
 * fois.
 */
class CountingFlowRate extends FlowRateReader {
  readonly asked: { readonly method: string; readonly window: DayWindow }[] = [];

  constructor(
    private readonly orders: readonly ServedOrder[],
    private readonly measure: Date | null = MEASURED_FROM,
    private readonly gestures: FlowGestureCounts = { byGesture: [], byReason: [] },
  ) {
    super();
  }

  measuredFrom(): Promise<Date | null> {
    return Promise.resolve(this.measure);
  }

  cellsBetween(window: DayWindow, openStopOrderIds: readonly string[]): Promise<FlowCell[]> {
    this.asked.push({ method: "cells", window });
    const cells = new Map<string, FlowCell>();
    for (const order of this.orders.filter((candidate) => within(window, candidate.day))) {
      const key = `${order.fulfillment}/${order.settlement}`;
      const cell = cells.get(key) ?? {
        fulfillment: order.fulfillment,
        settlement: order.settlement,
        served: 0,
        adjusted: 0,
        suffering: 0,
      };
      const suffering =
        !order.adjusted && (!order.handedOver || openStopOrderIds.includes(order.id));
      cells.set(key, {
        ...cell,
        served: cell.served + 1,
        adjusted: cell.adjusted + (order.adjusted ? 1 : 0),
        suffering: cell.suffering + (suffering ? 1 : 0),
      });
    }
    return Promise.resolve([...cells.values()]);
  }

  gesturesBetween(window: DayWindow): Promise<FlowGestureCounts> {
    this.asked.push({ method: "gestures", window });
    return Promise.resolve(this.gestures);
  }

  weeksBetween(window: DayWindow): Promise<FlowWeekCounts[]> {
    this.asked.push({ method: "weeks", window });
    return Promise.resolve([{ weekStart: "2030-07-08", served: 4, adjusted: 1, suffering: 1 }]);
  }
}

class OpenStopOrders extends OpenStopOrdersReader {
  readonly asked: DayWindow[] = [];

  constructor(private readonly ids: readonly string[]) {
    super();
  }

  orderIdsServedBetween(from: string, to: string): Promise<readonly string[]> {
    this.asked.push({ from, to });
    return Promise.resolve(this.ids);
  }
}

function served(id: string, patch: Partial<ServedOrder> = {}): ServedOrder {
  return {
    id,
    day: "2030-07-16",
    fulfillment: "delivery",
    settlement: "account",
    handedOver: true,
    adjusted: false,
    ...patch,
  };
}

function handlerOf(reader: FlowRateReader, stops: OpenStopOrdersReader): GetFlowRateHandler {
  return new GetFlowRateHandler(reader, stops, new FixedClock(NOW));
}

describe("GetFlowRateHandler", () => {
  it("🔴 une commande non remise ET à l'arrêt ouvert compte une seule fois en souffrance", async () => {
    const reader = new CountingFlowRate([
      served("o_adjusted", { adjusted: true, handedOver: false }),
      served("o_both", { handedOver: false }),
      served("o_counter", { fulfillment: "pickup" }),
      served("o_passed"),
    ]);
    const stops = new OpenStopOrders(["o_both", "o_counter", "o_adjusted"]);

    const view = await handlerOf(reader, stops).execute(
      new GetFlowRateQuery("2030-07-01", "2030-08-01"),
    );

    expect(view).toMatchObject({
      served: 4,
      adjusted: 1,
      suffering: 2,
      passed: 1,
      rate: 25,
      measured: true,
      measuredFrom: "2030-06-03",
      counted: { from: "2030-07-01", to: TODAY },
    });
    expect(view.detail.byFulfillment).toEqual([
      { fulfillment: "pickup", served: 1, adjusted: 0, suffering: 1, passed: 0, rate: 0 },
      { fulfillment: "delivery", served: 3, adjusted: 1, suffering: 1, passed: 1, rate: 33 },
    ]);
  });

  it("demande les arrêts ouverts UNE fois, sur la fenêtre qui couvre la période et la courbe", async () => {
    const reader = new CountingFlowRate([]);
    const stops = new OpenStopOrders([]);

    await handlerOf(reader, stops).execute(new GetFlowRateQuery("2030-07-01", "2030-08-01"));

    // La courbe part du jour de mesure (sa semaine en est la première comptée), et s'arrête à aujourd'hui.
    expect(stops.asked).toEqual([{ from: "2030-06-03", to: TODAY }]);
    expect(reader.asked).toEqual([
      { method: "cells", window: { from: "2030-07-01", to: TODAY } },
      { method: "gestures", window: { from: "2030-07-01", to: TODAY } },
      { method: "weeks", window: { from: "2030-06-03", to: TODAY } },
    ]);
  });

  it("🔴 une période d'avant la mesure est « non mesurée » : rien n'est compté, pas de taux", async () => {
    const reader = new CountingFlowRate([served("o_1", { day: "2030-05-10" })]);
    const stops = new OpenStopOrders([]);

    const view = await handlerOf(reader, stops).execute(
      new GetFlowRateQuery("2030-05-01", "2030-06-01"),
    );

    expect(view).toMatchObject({
      from: "2030-05-01",
      to: "2030-06-01",
      measured: false,
      counted: null,
      served: 0,
      passed: 0,
      rate: null,
    });
    expect(view.detail.byGesture).toEqual([]);
    expect(reader.asked.map((asked) => asked.method)).toEqual(["weeks"]);
  });

  it("rend la courbe de douze semaines, les semaines d'avant la mesure non mesurées", async () => {
    const view = await handlerOf(new CountingFlowRate([]), new OpenStopOrders([])).execute(
      new GetFlowRateQuery("2030-07-01", "2030-08-01"),
    );

    expect(view.curve).toHaveLength(12);
    expect(view.curve[0]).toMatchObject({ weekStart: "2030-04-29", measured: false, rate: null });
    expect(view.curve[5]).toMatchObject({ weekStart: "2030-06-03", measured: true, served: 0 });
    expect(view.curve[10]).toEqual({
      weekStart: "2030-07-08",
      measured: true,
      served: 4,
      adjusted: 1,
      suffering: 1,
      passed: 2,
      rate: 50,
    });
    expect(view.curve[11]?.weekStart).toBe("2030-07-15");
  });

  it("range les gestes et les motifs du plus fréquent au moins fréquent", async () => {
    const reader = new CountingFlowRate([served("o_1")], MEASURED_FROM, {
      byGesture: [
        { code: "stop_brought_back", gestures: 1, orders: 1 },
        { code: "handover_recorded", gestures: 3, orders: 2 },
      ],
      byReason: [{ code: "scan_missed", gestures: 4, orders: 3 }],
    });

    const view = await handlerOf(reader, new OpenStopOrders([])).execute(
      new GetFlowRateQuery("2030-07-01", "2030-08-01"),
    );

    expect(view.detail.byGesture).toEqual([
      { gesture: "handover_recorded", gestures: 3, orders: 2 },
      { gesture: "stop_brought_back", gestures: 1, orders: 1 },
    ]);
    expect(view.detail.byReason).toEqual([{ reasonCode: "scan_missed", gestures: 4, orders: 3 }]);
  });

  it("refuse sans jour de mesure, plutôt que d'en inventer un", async () => {
    const handler = handlerOf(new CountingFlowRate([], null), new OpenStopOrders([]));

    await expect(handler.execute(new GetFlowRateQuery("2030-07-01", "2030-08-01"))).rejects.toThrow(
      FlowRateMeasureMissingError,
    );
  });
});
