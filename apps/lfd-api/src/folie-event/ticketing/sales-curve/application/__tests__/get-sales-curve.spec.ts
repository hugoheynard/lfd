import { EventTicketTypes, type EventTicketTypeIds } from "../../../../programme/channels/index.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import { SalesCurveEventNotFoundError } from "../../domain/sales-curve-errors.js";
import { SalesCurveReader, type DailySales } from "../../domain/ports/sales-curve.reader.js";
import { GetSalesCurveHandler, GetSalesCurveQuery } from "../get-sales-curve.js";

class Events extends EventTicketTypes {
  of(eventId: string, companies: readonly string[]): Promise<EventTicketTypeIds | null> {
    const type = (id: string, name: string) => ({
      id,
      name,
      lowestPriceCents: 0,
      floorCents: null,
    });
    return Promise.resolve(
      companies.includes("arcs")
        ? {
            eventId,
            legalEntityId: "arcs",
            number: "EV-1",
            ticketTypes: [type("t1", "Entrée"), type("t2", "Table")],
          }
        : null,
    );
  }
}

class Sales extends SalesCurveReader {
  reads = 0;
  of(): Promise<readonly DailySales[]> {
    this.reads += 1;
    return Promise.resolve([
      { ticketTypeId: "old", printedName: "Prévente", day: "2030-01-01", count: 3 },
      { ticketTypeId: "t1", printedName: "Ancien nom", day: "2030-01-02", count: 1 },
    ]);
  }
}

describe("la courbe des ventes", () => {
  it("les tarifs de l'événement dans leur ordre, puis les archivés qui ont vendu", async () => {
    const handler = new GetSalesCurveHandler(new Scopes(), new Events(), new Sales());
    await expect(handler.execute(new GetSalesCurveQuery("e1", "marie"))).resolves.toEqual({
      ticketTypes: [
        { id: "t1", name: "Entrée", days: [{ day: "2030-01-02", count: 1 }] },
        { id: "t2", name: "Table", days: [] },
        { id: "old", name: "Prévente", days: [{ day: "2030-01-01", count: 3 }] },
      ],
    });
  });

  it("404 hors du mur, sans rien compter", async () => {
    const sales = new Sales();
    const handler = new GetSalesCurveHandler(new Scopes(["isere"]), new Events(), sales);
    await expect(handler.execute(new GetSalesCurveQuery("e1", "marie"))).rejects.toThrow(
      SalesCurveEventNotFoundError,
    );
    expect(sales.reads).toBe(0);
  });
});
