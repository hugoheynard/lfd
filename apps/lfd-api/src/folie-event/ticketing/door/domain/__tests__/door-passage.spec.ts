import { Ticket, type RegisteredTicketInput } from "../../../tickets/domain/ticket.js";
import {
  passageRef,
  presenceDeltaOf,
  recordPassage,
  type DoorDepositor,
  type ReportedPassage,
} from "../door-passage.js";
import { doorPresenceOf } from "../door-presence.js";

// Les dates sont le sujet et ne se comparent qu'entre elles.
const CREATED = new Date("2026-03-20T18:00:00.000Z");
const DURING = new Date("2026-03-20T21:12:00.000Z");
const SCAN_UNTIL = new Date("2026-03-21T02:00:00.000Z");
const RECEIVED = new Date("2026-03-20T21:13:00.000Z");

const DEPOSITOR: DoorDepositor = {
  accessId: "a1",
  legalEntityId: "arcs",
  sessionId: "s1",
  createdAt: CREATED,
  scanUntil: SCAN_UNTIL,
};

function ticket(id: string, sessionId = "s1"): Ticket {
  const input: RegisteredTicketInput = {
    id,
    code: "ABCD2345",
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId,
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
  };
  return Ticket.issueForRegistration(input);
}

const byQr = (clientId: string, ticketId: string | null, deviceAt = DURING): ReportedPassage => ({
  clientId,
  deviceAt,
  kind: "ticket_entry",
  ticket: { by: "qr", ticketId },
});

const byId = (clientId: string, ticketId: string): ReportedPassage => ({
  clientId,
  deviceAt: DURING,
  kind: "ticket_entry",
  ticket: { by: "id", ticketId },
});

function outcomeOf(passage: ReportedPassage, tickets: readonly Ticket[]) {
  const map = new Map(tickets.map((t) => [t.id, t]));
  return recordPassage(DEPOSITOR, passage, map, RECEIVED).outcome;
}

describe("recordPassage — un passage est un fait, classé (plan-e3, § 2)", () => {
  it("la première entrée d'un billet valide : `admitted`, le billet entré à l'heure du serveur", () => {
    const valid = ticket("tk1");
    const passage = recordPassage(
      DEPOSITOR,
      byQr("c1", "tk1"),
      new Map([["tk1", valid]]),
      RECEIVED,
    );
    expect(passage).toEqual({
      accessId: "a1",
      clientId: "c1",
      legalEntityId: "arcs",
      sessionId: "s1",
      kind: "ticket_entry",
      ticketId: "tk1",
      outcome: "admitted",
      deviceAt: DURING,
      receivedAt: RECEIVED,
      afterService: false,
    });
    expect(valid.snapshot()).toMatchObject({
      state: "used",
      firstEntryAt: RECEIVED,
      firstEntryPassage: passageRef("a1", "c1"),
    });
  });

  it("le même billet une seconde fois : `duplicate`", () => {
    const valid = ticket("tk1");
    expect(outcomeOf(byQr("c1", "tk1"), [valid])).toBe("admitted");
    expect(outcomeOf(byQr("c2", "tk1"), [valid])).toBe("duplicate");
  });

  it("un billet annulé qui passe : `cancelled`", () => {
    const cancelled = ticket("tk1");
    cancelled.cancelWithEvent(CREATED);
    expect(outcomeOf(byQr("c1", "tk1"), [cancelled])).toBe("cancelled");
  });

  it("un billet d'une autre séance de la société : `foreign`", () => {
    expect(outcomeOf(byQr("c1", "tk1"), [ticket("tk1", "s2")])).toBe("foreign");
  });

  it("un QR signé dont le billet n'est pas de la société : `foreign`, rien d'autre lu", () => {
    expect(outcomeOf(byQr("c1", "tk9"), [])).toBe("foreign");
  });

  it("une signature fausse, ou un identifiant inconnu : `unknown`", () => {
    expect(outcomeOf(byQr("c1", null), [])).toBe("unknown");
    expect(outcomeOf(byId("c1", "tk9"), [])).toBe("unknown");
  });

  it("une entrée sans billet et une sortie : classées par leur genre", () => {
    const walkIn: ReportedPassage = { clientId: "c1", deviceAt: DURING, kind: "walk_in" };
    const exit: ReportedPassage = { clientId: "c2", deviceAt: DURING, kind: "exit" };
    expect(outcomeOf(walkIn, [])).toBe("walk_in");
    expect(recordPassage(DEPOSITOR, exit, new Map(), RECEIVED)).toMatchObject({
      kind: "exit",
      outcome: "exit",
      ticketId: null,
    });
  });

  it("une heure du téléphone après la séance, ou avant l'accès : gardée, marquée `afterService`", () => {
    const late = new Date(SCAN_UNTIL.getTime() + 1);
    const early = new Date(CREATED.getTime() - 1);
    const at = (deviceAt: Date) =>
      recordPassage(DEPOSITOR, byQr("c1", null, deviceAt), new Map(), RECEIVED);
    expect(at(late)).toMatchObject({ afterService: true, deviceAt: late });
    expect(at(early).afterService).toBe(true);
    expect(at(SCAN_UNTIL).afterService).toBe(false);
  });
});

describe("le compteur de la porte (plan-e3, § 6.5)", () => {
  it("chaque passage compte selon son genre, quel que soit son classement", () => {
    const valid = ticket("tk1");
    const map = new Map([["tk1", valid]]);
    const passages = [
      byQr("c1", "tk1"),
      byQr("c2", "tk1"),
      byQr("c3", null),
      { clientId: "c4", deviceAt: DURING, kind: "walk_in" } as const,
      { clientId: "c5", deviceAt: DURING, kind: "exit" } as const,
    ].map((p) => recordPassage(DEPOSITOR, p, map, RECEIVED));
    expect(presenceDeltaOf(passages)).toEqual({ ticketEntries: 3, walkIns: 1, exits: 1 });
  });

  it("présents = entrées − sorties ; négatif affiché à zéro et signalé ; le maximum signalé", () => {
    expect(doorPresenceOf({ ticketEntries: 5, walkIns: 2, exits: 1 }, 6)).toEqual({
      ticketEntries: 5,
      walkIns: 2,
      exits: 1,
      present: 6,
      negative: false,
      overMaximum: false,
    });
    expect(doorPresenceOf({ ticketEntries: 1, walkIns: 0, exits: 3 }, 6)).toMatchObject({
      present: 0,
      negative: true,
    });
    expect(doorPresenceOf({ ticketEntries: 7, walkIns: 0, exits: 0 }, 6).overMaximum).toBe(true);
    expect(doorPresenceOf({ ticketEntries: 7, walkIns: 0, exits: 0 }, null).overMaximum).toBe(
      false,
    );
  });
});
