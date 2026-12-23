import { OfferQuotas, type EventOfferQuota } from "../../../../programme/channels/index.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import {
  EventReportReader,
  type EventReportFigures,
} from "../../domain/ports/event-report.reader.js";
import { ReportEventNotFoundError } from "../../domain/report-errors.js";
import { GetEventReportHandler, GetEventReportQuery } from "../get-event-report.js";

class Events extends OfferQuotas {
  readonly walls: (readonly string[])[] = [];
  of(eventId: string, legalEntityIds: readonly string[]): Promise<EventOfferQuota | null> {
    this.walls.push(legalEntityIds);
    return Promise.resolve(
      eventId === "e1" && legalEntityIds.includes("arcs")
        ? { eventId, legalEntityId: "arcs", title: "Années 80", offerQuota: null }
        : null,
    );
  }
}

const NONE = { issued: 0, standing: 0, used: 0, cancelled: 0, valueCents: 0 };

const FIGURES: EventReportFigures = {
  sold: { issued: 2, standing: 2, used: 0, cancelled: 0, valueCents: 3000 },
  offered: NONE,
  free: NONE,
  reissued: 0,
  refundedTickets: 0,
  resales: { count: 0, soldCents: 0, dueCents: 0 },
  presence: { ticketEntries: 0, walkIns: 0, exits: 0 },
  rates: [{ vatRatePercent: 5.5, collectedCents: 3000, refundDecidedCents: 0 }],
  money: {
    paidPurchases: 1,
    collectedCents: 3000,
    unticketedCents: 0,
    refundDecidedCents: 0,
    refundedCents: 0,
    toRefundCents: 0,
    refundedByHandPurchases: 0,
    refundedByHandCollectedCents: 0,
  },
};

class Reader extends EventReportReader {
  readonly asked: (readonly [string, string])[] = [];
  of(eventId: string, legalEntityId: string): Promise<EventReportFigures> {
    this.asked.push([eventId, legalEntityId]);
    return Promise.resolve(FIGURES);
  }
}

function report(companies: readonly string[] = ["arcs"]) {
  const events = new Events();
  const reader = new Reader();
  const handler = new GetEventReportHandler(new Scopes(companies), events, reader);
  return {
    events,
    reader,
    read: () => handler.execute(new GetEventReportQuery("e1", "staff-1")),
  };
}

describe("GetEventReportHandler — le bilan d'un événement", () => {
  it("lit le bilan sous la société de l'événement, et l'assemble", async () => {
    const { reader, read } = report();

    const view = await read();

    expect(reader.asked).toEqual([["e1", "arcs"]]);
    expect(view.revenue).toMatchObject({ collectedCents: 3000, netCents: 3000 });
    expect(view.tickets.sold).toEqual(FIGURES.sold);
  });

  it("404 hors du mur, sans rien lire : l'événement se cherche dans les sociétés de la personne", async () => {
    const { events, reader, read } = report(["isere"]);

    await expect(read()).rejects.toThrow(ReportEventNotFoundError);
    expect(events.walls).toEqual([["isere"]]);
    expect(reader.asked).toEqual([]);
  });
});
