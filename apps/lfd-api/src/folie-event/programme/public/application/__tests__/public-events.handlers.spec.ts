import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  ResaleTicketsOnSale,
  TakenSeats,
  type ResaleTickets,
  type SeatsTaken,
} from "../../../../ticketing/channels/index.js";
import { PublishedEvents, type PublishedEvent } from "../../../channels/index.js";
import { PublicEventNotFoundError } from "../../domain/public-errors.js";
import {
  GetPublicAvailabilityHandler,
  GetPublicAvailabilityQuery,
} from "../get-public-availability.js";
import { GetPublicEventHandler, GetPublicEventQuery } from "../get-public-event.js";
import { ListPublicSalesHandler } from "../list-public-sales.js";
import { ListPublicEventsHandler } from "../list-public-events.js";

// L'horloge est fixée ; les séances se placent avant ou après elle.
const NOW = new Date("2026-03-01T10:00:00.000Z");
const PAST = new Date("2026-02-20T21:00:00.000Z");
const SOON = new Date("2026-03-20T21:00:00.000Z");
const LATER = new Date("2026-03-21T21:00:00.000Z");

/** Les billets en revente que la billetterie rendrait. */
class Resales extends ResaleTicketsOnSale {
  asked = 0;
  constructor(private readonly tickets: readonly ResaleTickets[] = []) {
    super();
  }
  of(): Promise<readonly ResaleTickets[]> {
    this.asked += 1;
    return Promise.resolve(this.tickets);
  }
}

function published(over: Partial<PublishedEvent> = {}): PublishedEvent {
  return {
    id: "e1",
    legalEntityId: "arcs",
    slug: "annees-80",
    status: "published",
    title: { fr: "Années 80" },
    text: null,
    posterUrl: "affiche.png",
    posterColor: null,
    minimumAge: null,
    entryConditions: null,
    sellsAfterStart: false,
    soldOut: false,
    partnerLogos: [],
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
    vatRate: null,
    resale: { price: null, opens: "sold_out", closesMinutesBefore: 120, feeCents: 0 },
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
  addresses(): Promise<readonly string[]> {
    return Promise.resolve(this.rows.map((row) => row.slug));
  }
}

class Taken extends TakenSeats {
  readonly walls: (readonly string[])[] = [];

  of(_eventIds: readonly string[], legalEntityIds: readonly string[]): Promise<SeatsTaken> {
    this.walls.push(legalEntityIds);
    return Promise.resolve({
      bySession: new Map([["s1", 60]]),
      byTicketType: new Map([["t1", 12]]),
      rankByTicketType: new Map([["t3", 9]]),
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
        posterColor: null,
        startsAt: SOON.toISOString(),
        venue: { name: "La Terrasse", city: "Bourg" },
      },
    ]);
  });

  describe("la vente sur l'accueil", () => {
    const roomy = published().sessions.map((session) => ({ ...session, capacity: 100 }));
    const type = (over: Partial<PublishedEvent["ticketTypes"][number]>) =>
      published()
        .ticketTypes.slice(0, 1)
        .map((one) => ({ ...one, id: "t9", quota: null, priceCents: 1500, ...over }));
    const sales = (over: Partial<PublishedEvent>) =>
      new ListPublicSalesHandler(new Published([published(over)]), new Taken(), clock).execute();

    it("dit le tarif le moins cher, et si d'autres places coûtent plus", async () => {
      const two = [...type({ id: "t8", priceCents: 2500 }), ...type({})];
      expect(await sales({ sessions: roomy, ticketTypes: two })).toEqual([
        { slug: "annees-80", state: "open", fromPriceCents: 1500, mayCostMore: true },
      ]);
      expect(await sales({ sessions: roomy, ticketTypes: type({}) })).toMatchObject([
        { fromPriceCents: 1500, mayCostMore: false },
      ]);
      const steps = [{ id: "m", fromAt: null, manualBy: null, fromRank: 5, priceCents: 2000 }];
      expect(await sales({ sessions: roomy, ticketTypes: type({ steps }) })).toMatchObject([
        { fromPriceCents: 1500, mayCostMore: true },
      ]);
    });

    it("complète quand les places manquent, fermée quand rien ne se vend", async () => {
      const full = [{ state: "sold_out", fromPriceCents: null }];
      expect(await sales({})).toMatchObject(full);
      expect(await sales({ sessions: roomy, soldOut: true })).toMatchObject(full);
      const later = type({ salesOpenAt: SOON });
      expect(await sales({ sessions: roomy, ticketTypes: later })).toMatchObject([
        { state: "closed", fromPriceCents: null, mayCostMore: false },
      ]);
    });

    it("sans soirée, ne compte aucune place", async () => {
      const taken = new Taken();
      expect(await new ListPublicSalesHandler(new Published([]), taken, clock).execute()).toEqual(
        [],
      );
      expect(taken.walls).toEqual([]);
    });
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
    const handler = new GetPublicAvailabilityHandler(
      new Published([published()]),
      taken,
      new Resales(),
      clock,
    );
    expect(await handler.execute(new GetPublicAvailabilityQuery("annees-80"))).toEqual({
      status: "published",
      sessions: [
        { id: "s0", remaining: 10, open: false },
        { id: "s1", remaining: 0, open: true },
      ],
      ticketTypes: [
        {
          id: "t1",
          priceCents: 0,
          leftAtPrice: null,
          nextPriceCents: null,
          remaining: 18,
          onSale: true,
        },
        {
          id: "t2",
          priceCents: 0,
          leftAtPrice: null,
          nextPriceCents: null,
          remaining: null,
          onSale: true,
        },
      ],
      resales: [],
    });
    expect(taken.walls).toEqual([["arcs"]]);
  });

  const paid = (over: Partial<PublishedEvent["ticketTypes"][number]>) =>
    published()
      .ticketTypes.slice(0, 1)
      .map((type) => ({ ...type, id: "t3", quota: null, ...over }));
  const sale = (event: PublishedEvent, resales = new Resales()) =>
    new GetPublicAvailabilityHandler(new Published([event]), new Taken(), resales, clock).execute(
      new GetPublicAvailabilityQuery("annees-80"),
    );

  it("le prix est celui de la prochaine place, au rang que la garde lira", async () => {
    const step = { id: "m", fromAt: null, manualBy: null };
    const ticketTypes = paid({
      priceCents: 1000,
      steps: [
        { ...step, fromRank: 10, priceCents: 2000 },
        { ...step, id: "n", fromRank: 13, priceCents: 3000 },
      ],
    });
    expect((await sale(published({ ticketTypes }))).ticketTypes).toEqual([
      {
        id: "t3",
        priceCents: 2000,
        leftAtPrice: 3,
        nextPriceCents: 3000,
        remaining: null,
        onSale: true,
      },
    ]);
  });

  describe("les billets en revente", () => {
    const OPEN = {
      price: "paid",
      opens: "sold_out",
      closesMinutesBefore: 120,
      feeCents: 0,
    } as const;
    const ticket = { sessionId: "s1", ticketTypeId: "t3", count: 2, priceCents: 1500 };
    const event = (over: Partial<PublishedEvent> = {}) =>
      published({ ticketTypes: paid({ priceCents: 1500 }), resale: OPEN, ...over });

    it("revente fermée, ou soirée suspendue : la billetterie n'est pas interrogée", async () => {
      for (const closed of [
        event({ resale: { ...OPEN, price: null } }),
        event({ status: "paused" }),
      ]) {
        const resales = new Resales([ticket]);
        expect((await sale(closed, resales)).resales).toEqual([]);
        expect(resales.asked).toBe(0);
      }
    });

    it("à une séance complète, ils se montrent ; à une autre, ils attendent, sauf réglage contraire", async () => {
      const room = { id: "s2", doorsAt: SOON, startsAt: SOON, endsAt: LATER, capacity: 500 };
      const both = event({ sessions: [...published().sessions, room] });
      const resales = () => new Resales([ticket, { ...ticket, sessionId: "s2" }]);
      expect((await sale(both, resales())).resales).toEqual([ticket]);
      const always = { ...both, resale: { ...OPEN, opens: "always" as const } };
      expect((await sale(always, resales())).resales).toHaveLength(2);
    });

    it("à deux heures des portes, ils disparaissent de la page", async () => {
      const doorsAt = new Date(NOW.getTime() + 120 * 60_000);
      const sessions = published().sessions.map((session) => ({ ...session, doorsAt }));
      expect((await sale(event({ sessions }), new Resales([ticket]))).resales).toEqual([]);
    });
  });

  /** Régression : les tarifs cachés sortaient sur la page et dans les places. */
  it("un tarif caché n'est ni sur la page ni dans la vente", async () => {
    const event = published({ ticketTypes: paid({ hidden: true, name: { fr: "Secret" } }) });
    const page = await new GetPublicEventHandler(new Published([event]), clock).execute(
      new GetPublicEventQuery("annees-80"),
    );
    expect(page.ticketTypes).toEqual([]);
    expect((await sale(event)).ticketTypes).toEqual([]);
  });

  it("la page ne porte aucun prix : elle se garde en cache", async () => {
    const event = published({ ticketTypes: paid({ priceCents: 4173 }) });
    const page = await new GetPublicEventHandler(new Published([event]), clock).execute(
      new GetPublicEventQuery("annees-80"),
    );
    expect(JSON.stringify(page)).not.toMatch(/4173|price|remaining/iu);
  });

  it.each([
    ["suspendue", published({ status: "paused", ticketTypes: paid({}) })],
    ["annulée", published({ status: "cancelled", ticketTypes: paid({}) })],
    ["dont le tarif n'est pas ouvert", published({ ticketTypes: paid({ salesOpenAt: SOON }) })],
    ["dont le tarif est clos", published({ ticketTypes: paid({ salesCloseAt: PAST }) })],
  ])("une soirée %s ne se dit pas en vente", async (_case, event) => {
    expect((await sale(event)).ticketTypes.map(({ onSale }) => onSale)).toEqual([false]);
  });

  it("les places d'une page qu'on ne voit pas répondent comme une inconnue", async () => {
    const taken = new Taken();
    const handler = new GetPublicAvailabilityHandler(
      new Published([]),
      taken,
      new Resales(),
      clock,
    );
    await expect(handler.execute(new GetPublicAvailabilityQuery("x"))).rejects.toThrow(
      PublicEventNotFoundError,
    );
    expect(taken.walls).toEqual([]);
  });
});
