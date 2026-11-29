import { FixedOrderStates } from "../commands/__tests__/doorstep-doubles.js";
import { type OpenStopRow, OpenStopRowsReader } from "../../domain/ports/open-stop-rows.reader.js";
import { ListingOpenStops } from "../listing-open-stops.js";

/**
 * Les arrêts restés ouverts, publiés pour la comptabilité : la page lue sur
 * les tables de la livraison, l'état des commandes demandé au commerce pour
 * cette page seulement. Instants comparés entre eux seulement.
 */
const DEPARTED = new Date(1_000);

function row(stopId: string, orderId: string): OpenStopRow {
  return {
    stopId,
    roundId: "r_1",
    vehicleName: "Kangoo",
    passage: 1,
    serviceDay: "2030-03-12",
    departedAt: DEPARTED,
    returnedAt: null,
    orderId,
    reference: `ORD-${orderId}`,
    customerLabel: "Chalet",
    address: "12 rue du Test, 73150 Val d'Isère",
  };
}

class PagedRows extends OpenStopRowsReader {
  readonly asked: { readonly today: string; readonly offset: number; readonly limit: number }[] =
    [];

  page(
    today: string,
    window: { readonly offset: number; readonly limit: number },
  ): Promise<{ readonly rows: readonly OpenStopRow[]; readonly total: number }> {
    this.asked.push({ today, ...window });
    return Promise.resolve({ rows: [row("s_1", "o_1"), row("s_2", "o_2")], total: 7 });
  }
}

class AskedStates extends FixedOrderStates {
  readonly asked: (readonly string[])[] = [];

  override statesOf(orderIds: readonly string[]) {
    this.asked.push(orderIds);
    return super.statesOf(orderIds);
  }
}

describe("ListingOpenStops", () => {
  it("passe la fenêtre à la base, et ne demande au commerce que les commandes de la page", async () => {
    const rows = new PagedRows();
    const states = new AskedStates([{ orderId: "o_2", state: "handed_over", ready: true }]);

    const page = await new ListingOpenStops(rows, states).page("2030-03-13", {
      offset: 50,
      limit: 50,
    });

    expect(rows.asked).toEqual([{ today: "2030-03-13", offset: 50, limit: 50 }]);
    expect(states.asked).toEqual([["o_1", "o_2"]]);
    expect(page.total).toBe(7);
    expect(page.stops.map((stop) => [stop.stopId, stop.orderState])).toEqual([
      ["s_1", "open"],
      ["s_2", "handed_over"],
    ]);
  });
});
