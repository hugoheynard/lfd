import { GuestSeatsReader, type GuestSeat } from "../../../../../seating/channels/guests/index.js";
import { DoorSessionNotFoundError } from "../../domain/door-errors.js";
import type {
  DoorChanges,
  DoorCursor,
  DoorRoster,
  DoorScope,
  DoorTicket,
} from "../../domain/door-roster.js";
import { NO_PRESENCE } from "../../domain/door-presence.js";
import { DoorChangesReader, DoorRosterReader } from "../../domain/ports/door-roster.reader.js";
import { DoorTicketSearch } from "../../domain/ports/door-ticket-search.js";
import { TicketingKeysMissingError } from "../../../keys/domain/key-errors.js";
import {
  TicketVerificationKeys,
  type TicketVerificationKey,
} from "../../../keys/domain/ticket-verification-keys.js";
import {
  DOOR_CHANGES_PAGE,
  ListDoorChangesHandler,
  ListDoorChangesQuery,
} from "../list-door-changes.js";
import { ListDoorTablesHandler, ListDoorTablesQuery } from "../list-door-tables.js";
import { LoadDoorSessionHandler, LoadDoorSessionQuery } from "../load-door-session.js";
import {
  DOOR_SEARCH_LIMIT,
  SearchDoorTicketsHandler,
  SearchDoorTicketsQuery,
} from "../search-door-tickets.js";
import { DoorAccess } from "../../domain/door-access.js";
import { Accesses, doorSession, NOW, Reader, Sessions } from "./door-doubles.js";

const SCOPE: DoorScope = { legalEntityId: "arcs", sessionId: "s1" };

function ticket(id: string, over: Partial<DoorTicket> = {}): DoorTicket {
  return {
    id,
    code: "ABCDEFGH",
    ticketTypeId: "standard",
    ticketTypeName: { fr: "Entrée" },
    state: "valid",
    given: false,
    resold: false,
    holderName: "Ana Lopez",
    attendeeName: null,
    firstEntryAt: null,
    firstEntryDeviceAt: null,
    firstEntryAccessId: null,
    ...over,
  };
}

function door(id: string, label: string, sessionId = "s1"): DoorAccess {
  const session = doorSession({ sessionId });
  return DoorAccess.issue({ id, session, label, createdBy: "u1", openingHash: `#${id}`, at: NOW });
}

/** Les billets d'une séance, derrière le mur de la porte ; retient ce qu'on lui demande. */
class Roster extends DoorRosterReader {
  readonly asked: DoorScope[] = [];
  constructor(private readonly roster: DoorRoster) {
    super();
  }
  rosterOf(scope: DoorScope): Promise<DoorRoster> {
    this.asked.push(scope);
    return Promise.resolve(this.roster);
  }
}

class Changes extends DoorChangesReader {
  readonly asked: { scope: DoorScope; since: DoorCursor; limit: number }[] = [];
  constructor(private readonly page: DoorChanges) {
    super();
  }
  changesSince(scope: DoorScope, since: DoorCursor, limit: number): Promise<DoorChanges> {
    this.asked.push({ scope, since, limit });
    return Promise.resolve(this.page);
  }
}

class Search extends DoorTicketSearch {
  readonly asked: { scope: DoorScope; text: string; limit: number }[] = [];
  search(scope: DoorScope, text: string, limit: number): Promise<readonly DoorTicket[]> {
    this.asked.push({ scope, text, limit });
    return Promise.resolve([ticket("t1")]);
  }
}

class Keys extends TicketVerificationKeys {
  constructor(private readonly keys: readonly TicketVerificationKey[] | null) {
    super();
  }
  publicKeys(): readonly TicketVerificationKey[] {
    if (this.keys === null) {
      throw new TicketingKeysMissingError();
    }
    return this.keys;
  }
  withdrawnKids(): readonly string[] {
    return ["k0"];
  }
}

const KEYS = [{ kid: "k1", spki: "AAAA" }];
// Comparée à rien : l'heure d'une entrée, rendue telle quelle.
const ENTERED = new Date("2026-03-20T21:12:00.000Z");

describe("charger la séance sur le téléphone", () => {
  it("la séance, ses tarifs, ses billets sans e-mail, les clés publiques et le curseur", async () => {
    const roster = new Roster({
      tickets: [
        ticket("t1"),
        ticket("t2", { ticketTypeId: "vip", ticketTypeName: { fr: "Carré" }, state: "cancelled" }),
      ],
      presence: { ticketEntries: 3, walkIns: 1, exits: 6 },
      cursor: 42n,
    });
    const accesses = new Accesses();
    await accesses.add(door("a1", "Porte A"));
    await accesses.add(door("a2", "Porte d'ailleurs", "s2"));
    const handler = new LoadDoorSessionHandler(
      new Sessions(),
      roster,
      new Keys(KEYS),
      new Reader(accesses),
    );
    const view = await handler.execute(new LoadDoorSessionQuery(SCOPE));
    expect(roster.asked).toEqual([SCOPE]);
    expect(view).toMatchObject({
      session: { id: "s1", title: { fr: "Années 80" }, maxAttendance: 800 },
      doors: [{ id: "a1", label: "Porte A" }],
      ticketTypes: [
        { id: "standard", name: { fr: "Entrée" } },
        { id: "vip", name: { fr: "Carré" } },
      ],
      tickets: [
        { id: "t1", state: "valid", holderName: "Ana Lopez", ticketTypeId: "standard" },
        { id: "t2", state: "cancelled", ticketTypeId: "vip" },
      ],
      verificationKeys: KEYS,
      withdrawnKids: ["k0"],
      // Plus de sorties que d'entrées : zéro présent, et le compte négatif se signale.
      presence: { ticketEntries: 3, walkIns: 1, exits: 6, present: 0, negative: true },
      cursor: "42",
    });
    expect(view.tickets[0]).not.toHaveProperty("ticketTypeName");
  });

  it("une séance d'une autre société, ou retirée : 404, et aucun billet lu", async () => {
    const roster = new Roster({ tickets: [], presence: NO_PRESENCE, cursor: 0n });
    const elsewhere = new Sessions(doorSession({ legalEntityId: "isere" }));
    const handler = new LoadDoorSessionHandler(
      elsewhere,
      roster,
      new Keys(KEYS),
      new Reader(new Accesses()),
    );
    await expect(handler.execute(new LoadDoorSessionQuery(SCOPE))).rejects.toThrow(
      DoorSessionNotFoundError,
    );
    expect(roster.asked).toEqual([]);
  });

  it("sans clés posées : le refus nommé avant toute lecture", async () => {
    const roster = new Roster({ tickets: [], presence: NO_PRESENCE, cursor: 0n });
    const handler = new LoadDoorSessionHandler(
      new Sessions(),
      roster,
      new Keys(null),
      new Reader(new Accesses()),
    );
    await expect(handler.execute(new LoadDoorSessionQuery(SCOPE))).rejects.toThrow(
      TicketingKeysMissingError,
    );
    expect(roster.asked).toEqual([]);
  });
});

describe("ce qui a changé depuis le curseur du téléphone", () => {
  it("une page bornée, depuis le curseur reçu, dans le mur de l'accès", async () => {
    const changes = new Changes({
      tickets: [
        ticket("t3", {
          state: "used",
          firstEntryAt: ENTERED,
          firstEntryDeviceAt: ENTERED,
          firstEntryAccessId: "a2",
        }),
      ],
      passages: [
        {
          accessId: "a2",
          clientId: "c1",
          kind: "ticket_entry",
          ticketId: "t3",
          outcome: "admitted",
          deviceAt: ENTERED,
          afterService: false,
        },
      ],
      cursor: 7n,
      complete: true,
    });
    const view = await new ListDoorChangesHandler(changes, new Keys(KEYS)).execute(
      new ListDoorChangesQuery(SCOPE, 5n),
    );
    expect(changes.asked).toEqual([{ scope: SCOPE, since: 5n, limit: DOOR_CHANGES_PAGE }]);
    expect(view).toEqual({
      keys: { verificationKeys: KEYS, withdrawnKids: ["k0"] },
      ticketTypes: [{ id: "standard", name: { fr: "Entrée" } }],
      tickets: [
        {
          id: "t3",
          code: "ABCDEFGH",
          ticketTypeId: "standard",
          state: "used",
          given: false,
          resold: false,
          holderName: "Ana Lopez",
          attendeeName: null,
          firstEntryAt: ENTERED.toISOString(),
          firstEntryDeviceAt: ENTERED.toISOString(),
          firstEntryAccessId: "a2",
        },
      ],
      passages: [
        {
          accessId: "a2",
          clientId: "c1",
          kind: "ticket_entry",
          ticketId: "t3",
          outcome: "admitted",
          deviceAt: ENTERED.toISOString(),
          afterService: false,
        },
      ],
      cursor: "7",
      complete: true,
    });
  });
});

describe("les clés du QR, avec les changements", () => {
  const nothing: DoorChanges = { tickets: [], passages: [], cursor: 7n, complete: true };

  it("pas chargées : `null`, et les changements arrivent quand même", async () => {
    const view = await new ListDoorChangesHandler(new Changes(nothing), new Keys(null)).execute(
      new ListDoorChangesQuery(SCOPE, 5n),
    );
    expect(view).toMatchObject({ keys: null, cursor: "7" });
  });

  it("une autre panne ne se déguise pas en clés absentes", async () => {
    class Broken extends Keys {
      override publicKeys(): readonly TicketVerificationKey[] {
        throw new RangeError("autre chose");
      }
    }
    await expect(
      new ListDoorChangesHandler(new Changes(nothing), new Broken(KEYS)).execute(
        new ListDoorChangesQuery(SCOPE, 5n),
      ),
    ).rejects.toThrow(RangeError);
  });
});

class Seated extends GuestSeatsReader {
  of(): Promise<ReadonlyMap<string, GuestSeat>> {
    return Promise.resolve(new Map([["t1", { tableNumber: 7, seatNumber: 3 }]]));
  }
}

describe("chercher un billet à la porte", () => {
  it("le texte sans ses blancs, borné, dans le mur de l'accès", async () => {
    const search = new Search();
    const found = await new SearchDoorTicketsHandler(search, new Seated()).execute(
      new SearchDoorTicketsQuery(SCOPE, "  lopez "),
    );
    expect(search.asked).toEqual([{ scope: SCOPE, text: "lopez", limit: DOOR_SEARCH_LIMIT }]);
    expect(found).toEqual([
      {
        id: "t1",
        code: "ABCDEFGH",
        ticketTypeId: "standard",
        state: "valid",
        given: false,
        resold: false,
        holderName: "Ana Lopez",
        attendeeName: null,
        firstEntryAt: null,
        firstEntryDeviceAt: null,
        firstEntryAccessId: null,
        seat: { tableNumber: 7, seatNumber: 3 },
      },
    ]);
  });

  it("dit où est assis chaque billet, et rien d'autre", async () => {
    const view = await new ListDoorTablesHandler(new Seated()).execute(
      new ListDoorTablesQuery(SCOPE),
    );
    expect(view).toEqual({ seats: [{ ticketId: "t1", tableNumber: 7, seatNumber: 3 }] });
  });
});
