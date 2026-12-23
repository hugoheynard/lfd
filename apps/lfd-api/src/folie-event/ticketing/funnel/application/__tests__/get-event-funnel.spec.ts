import { OfferQuotas, type EventOfferQuota } from "../../../../programme/channels/index.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import { FunnelEventNotFoundError } from "../../domain/funnel-errors.js";
import { FunnelReader, type FunnelCount } from "../../domain/ports/funnel.reader.js";
import { GetEventFunnelHandler, GetEventFunnelQuery } from "../get-event-funnel.js";

class Events extends OfferQuotas {
  of(eventId: string, legalEntityIds: readonly string[]): Promise<EventOfferQuota | null> {
    return Promise.resolve(
      eventId === "e1" && legalEntityIds.includes("arcs")
        ? { eventId, legalEntityId: "arcs", title: "Années 80", offerQuota: null }
        : null,
    );
  }
}

class Counts extends FunnelReader {
  readonly asked: string[] = [];
  constructor(private readonly rows: readonly FunnelCount[]) {
    super();
  }
  ofEvent(eventId: string, legalEntityId: string): Promise<readonly FunnelCount[]> {
    this.asked.push(`${eventId}@${legalEntityId}`);
    return Promise.resolve(this.rows);
  }
}

const ROWS: readonly FunnelCount[] = [
  { sessionId: "s1", step: "viewed", day: "2026-03-01", count: 10 },
  { sessionId: "s2", step: "viewed", day: "2026-03-01", count: 5 },
  { sessionId: "s1", step: "paid", day: "2026-03-02", count: 2 },
];

describe("GetEventFunnel — le parcours d'un événement (plan-e4, § 5.7)", () => {
  it("rend les totaux dans l'ordre du parcours, zéros compris, et le détail tel quel", async () => {
    const counts = new Counts(ROWS);
    const handler = new GetEventFunnelHandler(new Scopes(), new Events(), counts);
    const view = await handler.execute(new GetEventFunnelQuery("e1", "staff"));
    expect(view.totals).toEqual([
      { step: "viewed", count: 15 },
      { step: "selected", count: 0 },
      { step: "held", count: 0 },
      { step: "paying", count: 0 },
      { step: "paid", count: 2 },
      { step: "expired", count: 0 },
      { step: "failed", count: 0 },
    ]);
    expect(view.counts).toBe(ROWS);
    expect(counts.asked).toEqual(["e1@arcs"]);
  });

  it("refuse un événement inconnu, ou d'une société que la personne ne gère pas", async () => {
    const handler = new GetEventFunnelHandler(new Scopes(["isere"]), new Events(), new Counts([]));
    await expect(handler.execute(new GetEventFunnelQuery("e1", "staff"))).rejects.toThrow(
      FunnelEventNotFoundError,
    );
  });
});
