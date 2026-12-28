import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { Deposited } from "../../../registration/application/__tests__/registration-doubles.js";
import { TicketEntries } from "../../../tickets/domain/ports/ticket-entries.js";
import { Ticket } from "../../../tickets/domain/ticket.js";
import type { DoorDepositor, DoorPassage, PresenceDelta } from "../../domain/door-passage.js";
import type { DoorScope } from "../../domain/door-roster.js";
import { DoorPassageLedger } from "../../domain/ports/door-passage-ledger.js";
import {
  RecordDoorPassagesCommand,
  RecordDoorPassagesHandler,
  type SentPassage,
} from "../record-door-passages.js";

// Les dates sont le sujet et ne se comparent qu'entre elles.
const CREATED = new Date("2026-03-20T18:00:00.000Z");
const DURING = new Date("2026-03-20T21:12:00.000Z");
const RECEIVED = new Date("2026-03-20T21:13:00.000Z");
const SCAN_UNTIL = new Date("2026-03-21T02:00:00.000Z");

const DEPOSITOR: DoorDepositor = {
  accessId: "a1",
  legalEntityId: "arcs",
  sessionId: "s1",
  createdAt: CREATED,
  scanUntil: SCAN_UNTIL,
};

function ticket(id: string, legalEntityId = "arcs"): Ticket {
  return Ticket.issueForRegistration({
    id,
    code: "ABCD2345",
    legalEntityId,
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    registrationId: "r1",
    holderName: "Ana",
    holderEmail: "ana@example.fr",
    print: {
      legalEntityName: "Les Arcs SAS",
      eventTitle: { fr: "Années 80" },
      startsAt: DURING,
      venueName: null,
      ticketTypeName: { fr: "Entrée" },
      priceCents: 0,
      mention: "free",
    },
    issuedAt: CREATED,
  });
}

/** Le registre en mémoire ; retient l'ordre des gestes. */
class Ledger extends DoorPassageLedger {
  readonly rows: DoorPassage[] = [];
  readonly counted: PresenceDelta[] = [];
  constructor(private readonly log: string[]) {
    super();
  }
  serialize(accessId: string): Promise<void> {
    this.log.push(`téléphone ${accessId}`);
    return Promise.resolve();
  }
  recorded(accessId: string, clientIds: readonly string[]): Promise<readonly DoorPassage[]> {
    return Promise.resolve(
      this.rows.filter((row) => row.accessId === accessId && clientIds.includes(row.clientId)),
    );
  }
  record(passages: readonly DoorPassage[]): Promise<void> {
    this.log.push("passages");
    this.rows.push(...passages);
    return Promise.resolve();
  }
  count(_scope: DoorScope, delta: PresenceDelta): Promise<void> {
    this.log.push("compteur");
    this.counted.push(delta);
    return Promise.resolve();
  }
}

/** Les billets en mémoire, derrière le mur de la société demandée. */
class Entries extends TicketEntries {
  readonly saved: string[] = [];
  readonly asked: (readonly string[])[] = [];
  constructor(
    private readonly log: string[],
    private readonly tickets: readonly Ticket[],
  ) {
    super();
  }
  lockWithin(ids: readonly string[], legalEntityId: string): Promise<readonly Ticket[]> {
    this.log.push("billets verrouillés");
    this.asked.push(ids);
    return Promise.resolve(
      this.tickets.filter((t) => ids.includes(t.id) && t.legalEntityId === legalEntityId),
    );
  }
  saveEntries(tickets: readonly Ticket[]): Promise<void> {
    this.log.push("entrées");
    this.saved.push(...tickets.map(({ id }) => id));
    return Promise.resolve();
  }
}

function scene(
  tickets: readonly Ticket[] = [ticket("tk1"), ticket("tk2"), ticket("tkX", "isere")],
) {
  const log: string[] = [];
  const ledger = new Ledger(log);
  const entries = new Entries(log, tickets);
  const handler = new RecordDoorPassagesHandler(
    new Deposited(),
    ledger,
    entries,
    new DirectUnitOfWork(),
    new FixedClock(RECEIVED),
  );
  const send = (passages: readonly SentPassage[]) =>
    handler.execute(new RecordDoorPassagesCommand(DEPOSITOR, passages));
  return { log, ledger, entries, send, tickets };
}

const entry = (clientId: string, qr: string): SentPassage => ({
  clientId,
  deviceAt: DURING,
  kind: "ticket_entry",
  ticket: { qr },
});

describe("RecordDoorPassagesHandler — les passages d'un téléphone", () => {
  it("classe chaque passage, écrit l'entrée, puis le registre et le compteur, dans cet ordre", async () => {
    const { log, ledger, entries, send, tickets } = scene();
    const results = await send([
      entry("c1", "qr:tk1"),
      entry("c2", "qr:tk1"),
      entry("c3", "faux"),
      entry("c4", "qr:tkX"),
      { clientId: "c5", deviceAt: DURING, kind: "ticket_entry", ticket: { ticketId: "tk404" } },
      { clientId: "c6", deviceAt: DURING, kind: "walk_in" },
      { clientId: "c7", deviceAt: DURING, kind: "exit" },
    ]);
    expect(results.map(({ clientId, outcome }) => [clientId, outcome])).toEqual([
      ["c1", "admitted"],
      ["c2", "duplicate"],
      ["c3", "unknown"],
      ["c4", "foreign"],
      ["c5", "unknown"],
      ["c6", "walk_in"],
      ["c7", "exit"],
    ]);
    expect(log).toEqual(["téléphone a1", "billets verrouillés", "entrées", "passages", "compteur"]);
    // Le billet d'une autre société n'est jamais lu : le mur est dans la requête.
    expect(entries.asked).toEqual([["tk1", "tk1", "tkX", "tk404"]]);
    expect(entries.saved).toEqual(["tk1"]);
    expect(tickets[0]?.snapshot()).toMatchObject({ state: "used", firstEntryAt: RECEIVED });
    expect(tickets[2]?.isValid).toBe(true);
    expect(ledger.counted).toEqual([{ ticketEntries: 5, walkIns: 1, exits: 1 }]);
  });

  it("rejoué, le lot rend les mêmes classements et ne compte rien deux fois", async () => {
    const { ledger, entries, send } = scene();
    const batch = [entry("c1", "qr:tk1"), entry("c2", "qr:tk2")];
    const first = await send(batch);
    const again = await send(batch);
    expect(again).toEqual(first);
    expect(ledger.rows).toHaveLength(2);
    expect(entries.saved).toEqual(["tk1", "tk2"]);
    expect(ledger.counted).toEqual([
      { ticketEntries: 2, walkIns: 0, exits: 0 },
      { ticketEntries: 0, walkIns: 0, exits: 0 },
    ]);
  });

  it("un identifiant envoyé deux fois dans le même lot : le premier fait foi", async () => {
    const { ledger, send } = scene();
    const results = await send([entry("c1", "qr:tk1"), entry("c1", "qr:tk2")]);
    expect(results).toEqual([
      { clientId: "c1", outcome: "admitted", afterService: false },
      { clientId: "c1", outcome: "admitted", afterService: false },
    ]);
    expect(ledger.rows.map(({ ticketId }) => ticketId)).toEqual(["tk1"]);
  });

  it("un passage dit fait après la séance est accepté, et marqué", async () => {
    const { send } = scene();
    const late = new Date(SCAN_UNTIL.getTime() + 60_000);
    const [result] = await send([{ clientId: "c1", deviceAt: late, kind: "walk_in" }]);
    expect(result).toEqual({ clientId: "c1", outcome: "walk_in", afterService: true });
  });
});

describe("RecordDoorPassagesHandler — les frontières du lot", () => {
  it("un lot vide ne classe rien et ne bouge aucun billet", async () => {
    const { ledger, entries, send } = scene();
    expect(await send([])).toEqual([]);
    expect(ledger.rows).toEqual([]);
    expect(entries.saved).toEqual([]);
  });

  it("un lot de 500 passages du même billet : une admission, 499 doublons, une seule écriture du billet", async () => {
    const { ledger, entries, send } = scene();
    const batch = Array.from({ length: 500 }, (_, index) => entry(`c${String(index)}`, "qr:tk1"));
    const results = await send(batch);
    expect(results).toHaveLength(500);
    expect(results.filter(({ outcome }) => outcome === "admitted")).toHaveLength(1);
    expect(results.filter(({ outcome }) => outcome === "duplicate")).toHaveLength(499);
    expect(entries.saved).toEqual(["tk1"]);
    expect(ledger.counted).toEqual([{ ticketEntries: 500, walkIns: 0, exits: 0 }]);
  });

  it("un lot à moitié rejoué : les connus gardent leur classement, seuls les neufs se comptent", async () => {
    const { ledger, entries, send } = scene();
    await send([entry("c1", "qr:tk1")]);
    const results = await send([
      entry("c2", "qr:tk1"),
      entry("c1", "qr:tk1"),
      { clientId: "c3", deviceAt: DURING, kind: "exit" },
    ]);
    expect(results.map(({ clientId, outcome }) => [clientId, outcome])).toEqual([
      ["c2", "duplicate"],
      // Le premier classement fait foi : rejoué après que le billet est entré, c1 reste `admitted`.
      ["c1", "admitted"],
      ["c3", "exit"],
    ]);
    expect(entries.saved).toEqual(["tk1"]);
    expect(ledger.counted.at(-1)).toEqual({ ticketEntries: 1, walkIns: 0, exits: 1 });
    expect(ledger.rows).toHaveLength(3);
  });

  it("deux billets passent dans un lot, le QR de l'un et l'identifiant de l'autre : deux admissions", async () => {
    const { entries, send } = scene();
    const results = await send([
      entry("c1", "qr:tk1"),
      { clientId: "c2", deviceAt: DURING, kind: "ticket_entry", ticket: { ticketId: "tk2" } },
    ]);
    expect(results.map(({ outcome }) => outcome)).toEqual(["admitted", "admitted"]);
    expect(entries.saved.toSorted()).toEqual(["tk1", "tk2"]);
  });

  it("le billet annulé, le billet d'ailleurs et le QR faux ne s'écrivent pas comme entrés, mais se comptent", async () => {
    const cancelled = ticket("tk1");
    cancelled.cancelWithEvent(CREATED);
    const { ledger, entries, send } = scene([cancelled, ticket("tkX", "isere")]);
    const results = await send([entry("c1", "qr:tk1"), entry("c2", "qr:tkX"), entry("c3", "faux")]);
    expect(results.map(({ outcome }) => outcome)).toEqual(["cancelled", "foreign", "unknown"]);
    expect(entries.saved).toEqual([]);
    expect(ledger.counted).toEqual([{ ticketEntries: 3, walkIns: 0, exits: 0 }]);
  });

  it("deux téléphones aux mêmes identifiants de passage ne se confondent pas", async () => {
    const { ledger, send } = scene();
    await send([{ clientId: "c1", deviceAt: DURING, kind: "walk_in" }]);
    // Un autre accès, mêmes `client_id` : la clé est (accès, client), pas le client seul.
    const other = new RecordDoorPassagesHandler(
      new Deposited(),
      ledger,
      new Entries([], []),
      new DirectUnitOfWork(),
      new FixedClock(RECEIVED),
    );
    const results = await other.execute(
      new RecordDoorPassagesCommand({ ...DEPOSITOR, accessId: "a2" }, [
        { clientId: "c1", deviceAt: DURING, kind: "exit" },
      ]),
    );
    expect(results).toEqual([{ clientId: "c1", outcome: "exit", afterService: false }]);
    expect(ledger.rows.map(({ accessId, outcome }) => [accessId, outcome])).toEqual([
      ["a1", "walk_in"],
      ["a2", "exit"],
    ]);
  });
});
