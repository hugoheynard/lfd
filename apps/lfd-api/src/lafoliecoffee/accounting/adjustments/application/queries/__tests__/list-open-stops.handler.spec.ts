import {
  OpenStopsReader,
  type OpenStop,
  type OpenStopsPage,
} from "../../../../../../delivery/channels/commerce/index.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { ListOpenStopsHandler } from "../list-open-stops.handler.js";
import { ListOpenStopsQuery } from "../list-open-stops.query.js";

/**
 * « Arrêts ouverts » : la lecture de la livraison, paginée, sous le jour de
 * Paris — à 00 h 30 l'été, l'UTC dit encore la veille. L'horloge est fixée
 * sur un instant écrit : la date est le sujet, comparée à sa propre fixture.
 */
const SUMMER_HALF_PAST_MIDNIGHT = new Date("2030-07-14T22:30:00.000Z");

const STOP: OpenStop = {
  stopId: "s_1",
  roundId: "r_1",
  vehicleName: "Kangoo",
  passage: 2,
  serviceDay: "2030-07-13",
  departedAt: new Date("2030-07-13T05:00:00.000Z"),
  returnedAt: null,
  orderId: "o_1",
  reference: "ORD-1",
  customerLabel: "Chalet",
  address: "12 rue du Test, 73150 Val d'Isère",
  orderState: "open",
};

class AskedStops extends OpenStopsReader {
  readonly asked: { readonly today: string; readonly offset: number; readonly limit: number }[] =
    [];

  page(
    today: string,
    window: { readonly offset: number; readonly limit: number },
  ): Promise<OpenStopsPage> {
    this.asked.push({ today, ...window });
    return Promise.resolve({ stops: [STOP], total: 31 });
  }
}

describe("ListOpenStopsHandler", () => {
  it("demande la page au jour de Paris, et rend la vue avec le total", async () => {
    const stops = new AskedStops();
    const handler = new ListOpenStopsHandler(stops, new FixedClock(SUMMER_HALF_PAST_MIDNIGHT));

    const view = await handler.execute(new ListOpenStopsQuery(3, 10));

    expect(stops.asked).toEqual([{ today: "2030-07-15", offset: 20, limit: 10 }]);
    expect(view).toEqual({
      before: "2030-07-15",
      stops: [
        {
          stopId: "s_1",
          roundId: "r_1",
          vehicleName: "Kangoo",
          passage: 2,
          serviceDay: "2030-07-13",
          departedAt: "2030-07-13T05:00:00.000Z",
          returnedAt: null,
          orderId: "o_1",
          orderNumber: "ORD-1",
          customerLabel: "Chalet",
          address: "12 rue du Test, 73150 Val d'Isère",
          orderState: "open",
        },
      ],
      total: 31,
      page: 3,
      pageSize: 10,
    });
  });
});
