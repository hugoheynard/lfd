import { OfferQuotas, type EventOfferQuota } from "../../../../programme/channels/index.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import { GuestsEventNotFoundError } from "../../domain/guest-errors.js";
import {
  GuestListReader,
  type GuestPage,
  type GuestSearch,
} from "../../domain/ports/guest-list.reader.js";
import { ListEventGuestsHandler, ListEventGuestsQuery } from "../list-event-guests.js";

// Les dates sont le sujet : rien ne les compare à l'horloge.
const AT = new Date("2026-03-01T10:00:00.000Z");
const START = new Date("2026-03-20T21:00:00.000Z");
const CANCELLED = new Date("2026-03-02T10:00:00.000Z");
const ENTERED = new Date("2026-03-20T21:12:00.000Z");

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

class Guests extends GuestListReader {
  readonly searches: GuestSearch[] = [];
  page(search: GuestSearch): Promise<GuestPage> {
    this.searches.push(search);
    return Promise.resolve({
      total: 7,
      guests: [
        {
          kind: "purchase",
          id: "o1",
          name: "Léa Martin",
          email: "lea@exemple.fr",
          at: AT,
          purchase: { state: "paid", totalCents: 3000 },
          tickets: [
            {
              id: "k1",
              code: "ABCD2345",
              sessionId: "s1",
              startsAt: START,
              ticketTypeId: "t1",
              ticketTypeName: { fr: "Entrée" },
              state: "cancelled",
              cancelledAt: CANCELLED,
              enteredAt: null,
              given: false,
              resold: false,
              holder: null,
              attendee: null,
            },
            {
              id: "k2",
              code: "EFGH2345",
              sessionId: "s1",
              startsAt: START,
              ticketTypeId: "t1",
              ticketTypeName: { fr: "Entrée" },
              state: "used",
              cancelledAt: null,
              enteredAt: ENTERED,
              given: false,
              resold: false,
              holder: null,
              attendee: null,
            },
          ],
        },
      ],
    });
  }
}

function list(companies: readonly string[] = ["arcs"]) {
  const events = new Events();
  const guests = new Guests();
  const handler = new ListEventGuestsHandler(new Scopes(companies), events, guests);
  const filters = { text: "lea", offset: 50, limit: 50 };
  return {
    events,
    guests,
    read: () => handler.execute(new ListEventGuestsQuery("e1", filters, "staff-1")),
  };
}

describe("ListEventGuestsHandler — les inscrits d'un événement", () => {
  it("lit la page dans la société de l'événement, avec la recherche, billets entrés compris", async () => {
    const { guests, read } = list();
    await expect(read()).resolves.toEqual({
      items: [
        {
          kind: "purchase",
          id: "o1",
          name: "Léa Martin",
          email: "lea@exemple.fr",
          at: AT.toISOString(),
          purchase: { state: "paid", totalCents: 3000 },
          tickets: [
            {
              id: "k1",
              code: "ABCD2345",
              sessionId: "s1",
              startsAt: START.toISOString(),
              ticketTypeId: "t1",
              ticketTypeName: { fr: "Entrée" },
              state: "cancelled",
              cancelledAt: CANCELLED.toISOString(),
              enteredAt: null,
              given: false,
              resold: false,
              holder: null,
              attendee: null,
            },
            {
              id: "k2",
              code: "EFGH2345",
              sessionId: "s1",
              startsAt: START.toISOString(),
              ticketTypeId: "t1",
              ticketTypeName: { fr: "Entrée" },
              state: "used",
              cancelledAt: null,
              enteredAt: ENTERED.toISOString(),
              given: false,
              resold: false,
              holder: null,
              attendee: null,
            },
          ],
        },
      ],
      total: 7,
      offset: 50,
      limit: 50,
    });
    expect(guests.searches).toEqual([
      { eventId: "e1", legalEntityId: "arcs", text: "lea", offset: 50, limit: 50 },
    ]);
  });

  it("404 hors du mur, sans rien lire des inscrits", async () => {
    const { events, guests, read } = list(["isere"]);
    await expect(read()).rejects.toThrow(GuestsEventNotFoundError);
    expect(events.walls).toEqual([["isere"]]);
    expect(guests.searches).toEqual([]);
  });
});
