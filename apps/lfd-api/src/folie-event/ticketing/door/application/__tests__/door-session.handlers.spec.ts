import { DoorSessionNotFoundError } from "../../domain/door-errors.js";
import type {
  DoorChanges,
  DoorCursor,
  DoorRoster,
  DoorScope,
  DoorTicket,
} from "../../domain/door-roster.js";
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
import { LoadDoorSessionHandler, LoadDoorSessionQuery } from "../load-door-session.js";
import {
  DOOR_SEARCH_LIMIT,
  SearchDoorTicketsHandler,
  SearchDoorTicketsQuery,
} from "../search-door-tickets.js";
import { doorSession, Sessions } from "./door-doubles.js";

const SCOPE: DoorScope = { legalEntityId: "arcs", sessionId: "s1" };

function ticket(id: string, over: Partial<DoorTicket> = {}): DoorTicket {
  return {
    id,
    code: "ABCDEFGH",
    ticketTypeId: "standard",
    ticketTypeName: { fr: "Entrée" },
    state: "valid",
    holderName: "Ana Lopez",
    ...over,
  };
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
}

const KEYS = [{ kid: "k1", spki: "AAAA" }];

describe("charger la séance sur le téléphone", () => {
  it("la séance, ses tarifs, ses billets sans e-mail, les clés publiques et le curseur", async () => {
    const roster = new Roster({
      tickets: [
        ticket("t1"),
        ticket("t2", { ticketTypeId: "vip", ticketTypeName: { fr: "Carré" }, state: "cancelled" }),
      ],
      cursor: 42n,
    });
    const handler = new LoadDoorSessionHandler(new Sessions(), roster, new Keys(KEYS));
    const view = await handler.execute(new LoadDoorSessionQuery(SCOPE));
    expect(roster.asked).toEqual([SCOPE]);
    expect(view).toMatchObject({
      session: { id: "s1", title: { fr: "Années 80" }, maxAttendance: 800 },
      ticketTypes: [
        { id: "standard", name: { fr: "Entrée" } },
        { id: "vip", name: { fr: "Carré" } },
      ],
      tickets: [
        { id: "t1", state: "valid", holderName: "Ana Lopez", ticketTypeId: "standard" },
        { id: "t2", state: "cancelled", ticketTypeId: "vip" },
      ],
      verificationKeys: KEYS,
      cursor: "42",
    });
    expect(view.tickets[0]).not.toHaveProperty("ticketTypeName");
  });

  it("une séance d'une autre société, ou retirée : 404, et aucun billet lu", async () => {
    const roster = new Roster({ tickets: [], cursor: 0n });
    const elsewhere = new Sessions(doorSession({ legalEntityId: "isere" }));
    const handler = new LoadDoorSessionHandler(elsewhere, roster, new Keys(KEYS));
    await expect(handler.execute(new LoadDoorSessionQuery(SCOPE))).rejects.toThrow(
      DoorSessionNotFoundError,
    );
    expect(roster.asked).toEqual([]);
  });

  it("sans clés posées : le refus nommé avant toute lecture", async () => {
    const roster = new Roster({ tickets: [], cursor: 0n });
    const handler = new LoadDoorSessionHandler(new Sessions(), roster, new Keys(null));
    await expect(handler.execute(new LoadDoorSessionQuery(SCOPE))).rejects.toThrow(
      TicketingKeysMissingError,
    );
    expect(roster.asked).toEqual([]);
  });
});

describe("ce qui a changé depuis le curseur du téléphone", () => {
  it("une page bornée, depuis le curseur reçu, dans le mur de l'accès", async () => {
    const changes = new Changes({ tickets: [ticket("t3")], cursor: 7n, complete: true });
    const view = await new ListDoorChangesHandler(changes).execute(
      new ListDoorChangesQuery(SCOPE, 5n),
    );
    expect(changes.asked).toEqual([{ scope: SCOPE, since: 5n, limit: DOOR_CHANGES_PAGE }]);
    expect(view).toEqual({
      ticketTypes: [{ id: "standard", name: { fr: "Entrée" } }],
      tickets: [
        {
          id: "t3",
          code: "ABCDEFGH",
          ticketTypeId: "standard",
          state: "valid",
          holderName: "Ana Lopez",
        },
      ],
      cursor: "7",
      complete: true,
    });
  });
});

describe("chercher un billet à la porte", () => {
  it("le texte sans ses blancs, borné, dans le mur de l'accès", async () => {
    const search = new Search();
    const found = await new SearchDoorTicketsHandler(search).execute(
      new SearchDoorTicketsQuery(SCOPE, "  lopez "),
    );
    expect(search.asked).toEqual([{ scope: SCOPE, text: "lopez", limit: DOOR_SEARCH_LIMIT }]);
    expect(found).toEqual([
      {
        id: "t1",
        code: "ABCDEFGH",
        ticketTypeId: "standard",
        state: "valid",
        holderName: "Ana Lopez",
      },
    ]);
  });
});
