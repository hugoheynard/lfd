import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import type {
  DoorPageRequest,
  DoorTicketTally,
  FlaggedPassage,
  FlaggedPassagePage,
} from "../../domain/door-flags.js";
import { DoorSessionNotFoundError } from "../../domain/door-errors.js";
import type { PresenceDelta } from "../../domain/door-passage.js";
import type { DoorScope } from "../../domain/door-roster.js";
import { DoorFlaggedPassagesReader } from "../../domain/ports/door-flagged-passages.reader.js";
import { DoorPresenceReader } from "../../domain/ports/door-presence.reader.js";
import { DoorTicketTallyReader } from "../../domain/ports/door-ticket-tally.reader.js";
import { GetDoorCounterHandler, GetDoorCounterQuery } from "../get-door-counter.js";
import { doorSession, NOW, Sessions } from "./door-doubles.js";

/** Les lectures de la porte, qui notent le mur qu'on leur passe. */
class Tally extends DoorTicketTallyReader {
  readonly walls: DoorScope[] = [];
  constructor(private readonly tally: DoorTicketTally) {
    super();
  }
  of(scope: DoorScope): Promise<DoorTicketTally> {
    this.walls.push(scope);
    return Promise.resolve(this.tally);
  }
}

class Presence extends DoorPresenceReader {
  constructor(private readonly counts: PresenceDelta) {
    super();
  }
  of(): Promise<PresenceDelta> {
    return Promise.resolve(this.counts);
  }
}

class Flagged extends DoorFlaggedPassagesReader {
  readonly asked: DoorPageRequest[] = [];
  constructor(private readonly page: FlaggedPassagePage) {
    super();
  }
  pageOf(_scope: DoorScope, page: DoorPageRequest): Promise<FlaggedPassagePage> {
    this.asked.push(page);
    return Promise.resolve(this.page);
  }
}

const DOUBLE: FlaggedPassage = {
  accessId: "a1",
  accessLabel: "Porte B",
  kind: "ticket_entry",
  outcome: "duplicate",
  afterService: false,
  deviceAt: NOW,
  receivedAt: NOW,
  ticket: { id: "t1", code: "ABCDEFGH", holderName: "Ana" },
};

function scene(
  counts: PresenceDelta,
  maxAttendance: number | null = 800,
  companies: readonly string[] = ["arcs"],
) {
  const tally = new Tally({ entered: 3, expected: 10 });
  const flagged = new Flagged({ items: [DOUBLE], total: 7 });
  const handler = new GetDoorCounterHandler(
    new Scopes(companies),
    new Sessions(doorSession({ maxAttendance })),
    tally,
    new Presence(counts),
    flagged,
  );
  const read = (page: DoorPageRequest = { offset: 0, limit: 50 }) =>
    handler.execute(new GetDoorCounterQuery("s1", page, "staff-1"));
  return { read, tally, flagged };
}

describe("GetDoorCounterHandler — le compteur de la porte, pour l'équipe", () => {
  it("rend les billets, les passages, les présents et la page des signalés, lus dans le mur de la séance", async () => {
    const { read, tally, flagged } = scene({ ticketEntries: 3, walkIns: 2, exits: 1 });
    const view = await read({ offset: 50, limit: 20 });
    expect(view).toEqual({
      entered: 3,
      expected: 10,
      ticketEntries: 3,
      walkIns: 2,
      exits: 1,
      present: 4,
      maxAttendance: 800,
      overMaximum: false,
      negative: false,
      flagged: {
        items: [{ ...DOUBLE, deviceAt: NOW.toISOString(), receivedAt: NOW.toISOString() }],
        total: 7,
        offset: 50,
        limit: 20,
      },
    });
    expect(tally.walls).toEqual([{ legalEntityId: "arcs", sessionId: "s1" }]);
    expect(flagged.asked).toEqual([{ offset: 50, limit: 20 }]);
  });

  it("signale un dépassement du maximum du lieu, sans rien refuser", async () => {
    const view = await scene({ ticketEntries: 2, walkIns: 1, exits: 0 }, 2).read();
    expect(view).toMatchObject({ present: 3, maxAttendance: 2, overMaximum: true });
  });

  it("un compte négatif s'affiche à zéro, et se signale", async () => {
    const view = await scene({ ticketEntries: 0, walkIns: 0, exits: 2 }).read();
    expect(view).toMatchObject({ present: 0, negative: true, overMaximum: false });
  });

  it("sans lieu, rien à dépasser", async () => {
    const view = await scene({ ticketEntries: 900, walkIns: 0, exits: 0 }, null).read();
    expect(view).toMatchObject({ maxAttendance: null, overMaximum: false });
  });

  it("une séance d'une autre société répond comme une séance inconnue", async () => {
    await expect(
      scene({ ticketEntries: 0, walkIns: 0, exits: 0 }, 800, ["isere"]).read(),
    ).rejects.toThrow(DoorSessionNotFoundError);
  });
});
