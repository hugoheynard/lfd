import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { TakenSeats, type SeatsTaken } from "../../../../ticketing/channels/index.js";
import { PublishedEvents, type PublishedEvent } from "../../../channels/index.js";
import { PublicEventNotFoundError } from "../../domain/public-errors.js";
import {
  GetPublicAvailabilityHandler,
  GetPublicAvailabilityQuery,
} from "../get-public-availability.js";
import { GetPublicEventHandler, GetPublicEventQuery } from "../get-public-event.js";
import { ListPublicEventsHandler } from "../list-public-events.js";

// L'horloge est fixée ; les séances se placent avant ou après elle.
const NOW = new Date("2026-03-01T10:00:00.000Z");
const PAST = new Date("2026-02-20T21:00:00.000Z");
const SOON = new Date("2026-03-20T21:00:00.000Z");
const LATER = new Date("2026-03-21T21:00:00.000Z");

function published(over: Partial<PublishedEvent> = {}): PublishedEvent {
  return {
    id: "e1",
    legalEntityId: "arcs",
    slug: "annees-80",
    status: "published",
    title: { fr: "Années 80" },
    text: null,
    posterUrl: "affiche.png",
    venue: {
      name: "La Terrasse",
      line1: "Front de neige",
      line2: "",
      postalCode: "73700",
      city: "Bourg",
      countryCode: "FR",
    },
    sessions: [
      { id: "s0", doorsAt: PAST, startsAt: PAST, endsAt: PAST, capacity: 10 },
      { id: "s1", doorsAt: SOON, startsAt: SOON, endsAt: LATER, capacity: 50 },
    ],
    ticketTypes: [
      {
        id: "t1",
        name: { fr: "Entrée libre" },
        priceCents: 0,
        quota: 30,
        maxPerOrder: 6,
        salesOpenAt: null,
        salesCloseAt: null,
        vatRate: null,
        floorCents: null,
        ceilingCents: null,
        hidden: false,
        steps: [],
      },
      {
        id: "t2",
        name: { fr: "Invité" },
        priceCents: 0,
        quota: null,
        maxPerOrder: 2,
        salesOpenAt: null,
        salesCloseAt: null,
        vatRate: null,
        floorCents: null,
        ceilingCents: null,
        hidden: false,
        steps: [],
      },
    ],
    ...over,
  };
}

class Published extends PublishedEvents {
  readonly asked: { readonly slug: string; readonly at: Date }[] = [];

  constructor(private readonly rows: readonly PublishedEvent[]) {
    super();
  }
  upcoming(): Promise<readonly PublishedEvent[]> {
    return Promise.resolve(this.rows);
  }
  bySlug(slug: string, at: Date): Promise<PublishedEvent | null> {
    this.asked.push({ slug, at });
    return Promise.resolve(this.rows.find((row) => row.slug === slug) ?? null);
  }
}

class Taken extends TakenSeats {
  readonly walls: (readonly string[])[] = [];

  of(_eventIds: readonly string[], legalEntityIds: readonly string[]): Promise<SeatsTaken> {
    this.walls.push(legalEntityIds);
    return Promise.resolve({
      bySession: new Map([["s1", 60]]),
      byTicketType: new Map([["t1", 12]]),
    });
  }
}

const clock = new FixedClock(NOW);

describe("Les lectures publiques des soirées", () => {
  it("la liste dit la prochaine séance, sans identifiant ni société", async () => {
    const list = await new ListPublicEventsHandler(new Published([published()]), clock).execute();
    expect(list).toEqual([
      {
        slug: "annees-80",
        title: { fr: "Années 80" },
        posterUrl: "affiche.png",
        startsAt: SOON.toISOString(),
        venue: { name: "La Terrasse", city: "Bourg" },
      },
    ]);
  });

  it("la page ne porte ni identifiant d'événement, ni société, et lit à l'heure de l'horloge", async () => {
    const reader = new Published([published()]);
    const page = await new GetPublicEventHandler(reader, clock).execute(
      new GetPublicEventQuery("annees-80"),
    );
    expect(page).toMatchObject({ slug: "annees-80", status: "published" });
    expect(JSON.stringify(page)).not.toMatch(/arcs|"e1"|EV-|version/);
    expect(reader.asked).toEqual([{ slug: "annees-80", at: NOW }]);
  });

  it("une page qu'on ne voit pas répond comme une inconnue", async () => {
    const act = new GetPublicEventHandler(new Published([]), clock).execute(
      new GetPublicEventQuery("brouillon"),
    );
    await expect(act).rejects.toThrow(PublicEventNotFoundError);
  });

  it("les places qui restent : jamais sous zéro, sans quota rien, au mur de la société", async () => {
    const taken = new Taken();
    const handler = new GetPublicAvailabilityHandler(new Published([published()]), taken, clock);
    expect(await handler.execute(new GetPublicAvailabilityQuery("annees-80"))).toEqual({
      sessions: [
        { id: "s0", remaining: 10 },
        { id: "s1", remaining: 0 },
      ],
      ticketTypes: [
        { id: "t1", remaining: 18 },
        { id: "t2", remaining: null },
      ],
    });
    expect(taken.walls).toEqual([["arcs"]]);
  });

  it("les places d'une page qu'on ne voit pas répondent comme une inconnue", async () => {
    const taken = new Taken();
    const handler = new GetPublicAvailabilityHandler(new Published([]), taken, clock);
    await expect(handler.execute(new GetPublicAvailabilityQuery("x"))).rejects.toThrow(
      PublicEventNotFoundError,
    );
    expect(taken.walls).toEqual([]);
  });
});
