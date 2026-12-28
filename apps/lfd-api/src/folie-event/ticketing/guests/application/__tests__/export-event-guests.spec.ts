import { EventTicketTypes, type EventTicketTypeIds } from "../../../../programme/channels/index.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import { GuestsEventNotFoundError } from "../../domain/guest-errors.js";
import {
  GuestListReader,
  type Guest,
  type GuestPage,
  type GuestSearch,
} from "../../domain/ports/guest-list.reader.js";
import {
  EXPORT_SLICE,
  ExportEventGuestsHandler,
  ExportEventGuestsQuery,
} from "../export-event-guests.js";

class Events extends EventTicketTypes {
  of(eventId: string, companies: readonly string[]): Promise<EventTicketTypeIds | null> {
    return Promise.resolve(
      companies.includes("arcs")
        ? { eventId, legalEntityId: "arcs", number: "EV-2026-0042", ticketTypes: [] }
        : null,
    );
  }
}

/** Une inscription arrive après la première tranche : tout se décale d'un rang. */
class ShiftingGuests extends GuestListReader {
  readonly searches: GuestSearch[] = [];
  constructor(private guests: readonly Guest[]) {
    super();
  }
  page(search: GuestSearch): Promise<GuestPage> {
    this.searches.push(search);
    const guests = this.guests.slice(search.offset, search.offset + search.limit);
    this.guests = [guestOf(`arrivée${String(this.searches.length)}`), ...this.guests];
    return Promise.resolve({ guests, total: this.guests.length });
  }
}

// La date n'est comparée à aucune horloge.
const guestOf = (id: string): Guest => ({
  kind: "registration",
  id,
  name: id,
  email: `${id}@test.fr`,
  at: new Date("2030-01-02T10:00:00.000Z"),
  purchase: null,
  tickets: [],
});

describe("l'export des inscrits d'un événement", () => {
  it("lit toutes les tranches, sans doubler une ligne décalée par une inscription", async () => {
    const all = Array.from({ length: EXPORT_SLICE + 5 }, (_, rank) => guestOf(`g${String(rank)}`));
    const guests = new ShiftingGuests(all);
    const file = await new ExportEventGuestsHandler(new Scopes(), new Events(), guests).execute(
      new ExportEventGuestsQuery("e1", "marie"),
    );
    expect(file.fileName).toBe("inscrits-EV-2026-0042.csv");
    const rows = file.csv.trimEnd().split("\r\n").slice(1);
    expect(rows).toHaveLength(all.length);
    expect(new Set(rows).size).toBe(all.length);
    expect(guests.searches.map(({ offset }) => offset)).toEqual([0, EXPORT_SLICE]);
    expect(guests.searches.every(({ legalEntityId }) => legalEntityId === "arcs")).toBe(true);
  });

  it("404 hors du mur, sans rien lire des inscrits", async () => {
    const guests = new ShiftingGuests([]);
    const handler = new ExportEventGuestsHandler(new Scopes(["isere"]), new Events(), guests);
    await expect(handler.execute(new ExportEventGuestsQuery("e1", "marie"))).rejects.toThrow(
      GuestsEventNotFoundError,
    );
    expect(guests.searches).toEqual([]);
  });
});
