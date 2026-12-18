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

describe("recordPassage — les frontières", () => {
  const at = (passage: ReportedPassage, tickets: readonly Ticket[] = []) =>
    recordPassage(DEPOSITOR, passage, new Map(tickets.map((t) => [t.id, t])), RECEIVED);

  it("la fenêtre du service est fermée aux deux bouts : `created_at` et `scan_until` eux-mêmes ne signalent pas", () => {
    const walk = (deviceAt: Date): ReportedPassage => ({
      clientId: "c1",
      deviceAt,
      kind: "walk_in",
    });
    expect(at(walk(CREATED)).afterService).toBe(false);
    expect(at(walk(new Date(CREATED.getTime() - 1))).afterService).toBe(true);
    expect(at(walk(SCAN_UNTIL)).afterService).toBe(false);
    expect(at(walk(new Date(SCAN_UNTIL.getTime() + 1))).afterService).toBe(true);
  });

  it("une sortie et une entrée sans billet se marquent hors service comme un billet", () => {
    const late = new Date(SCAN_UNTIL.getTime() + 1);
    expect(at({ clientId: "c1", deviceAt: late, kind: "exit" }).afterService).toBe(true);
    expect(at({ clientId: "c2", deviceAt: late, kind: "walk_in" }).afterService).toBe(true);
  });

  it("l'heure du téléphone ne décide de rien : un passage hors service d'un billet valide est `admitted`", () => {
    const valid = ticket("tk1");
    const late = new Date(SCAN_UNTIL.getTime() + 7 * 24 * 3_600_000);
    const passage = at(byQr("c1", "tk1", late), [valid]);
    expect(passage).toMatchObject({
      outcome: "admitted",
      afterService: true,
      receivedAt: RECEIVED,
    });
    expect(valid.snapshot()).toMatchObject({ firstEntryAt: RECEIVED });
  });

  it("un billet d'une autre séance désigné par son identifiant : `foreign`, et le billet reste valide", () => {
    const other = ticket("tk1", "s2");
    expect(at(byId("c1", "tk1"), [other]).outcome).toBe("foreign");
    expect(other.isValid).toBe(true);
  });

  it("un `foreign`, un `unknown` et un `cancelled` ne marquent aucun billet entré", () => {
    const cancelled = ticket("tk1");
    cancelled.cancelWithEvent(CREATED);
    const elsewhere = ticket("tk2", "s2");
    expect(at(byQr("c1", "tk1"), [cancelled]).outcome).toBe("cancelled");
    expect(at(byQr("c2", "tk2"), [elsewhere]).outcome).toBe("foreign");
    expect(at(byQr("c3", null)).outcome).toBe("unknown");
    expect(cancelled.snapshot().state).toBe("cancelled");
    expect(elsewhere.snapshot().state).toBe("valid");
  });

  it("un billet déjà entré par une autre porte : `duplicate`, et sa première entrée ne bouge pas", () => {
    const valid = ticket("tk1");
    at(byQr("c1", "tk1"), [valid]);
    const second = recordPassage(
      { ...DEPOSITOR, accessId: "a2" },
      byQr("c9", "tk1"),
      new Map([["tk1", valid]]),
      new Date(RECEIVED.getTime() + 60_000),
    );
    expect(second.outcome).toBe("duplicate");
    expect(valid.snapshot()).toMatchObject({
      firstEntryAt: RECEIVED,
      firstEntryPassage: passageRef("a1", "c1"),
    });
  });

  it("un billet qui passe trois fois : une admission, deux doublons", () => {
    const valid = ticket("tk1");
    const outcomes = ["c1", "c2", "c3"].map((id) => at(byQr(id, "tk1"), [valid]).outcome);
    expect(outcomes).toEqual(["admitted", "duplicate", "duplicate"]);
  });
});

describe("le compteur — les frontières", () => {
  it("un lot vide n'ajoute rien", () => {
    expect(presenceDeltaOf([])).toEqual({ ticketEntries: 0, walkIns: 0, exits: 0 });
  });

  it("le maximum du lieu est atteint sans être dépassé ; un de plus le signale", () => {
    expect(doorPresenceOf({ ticketEntries: 6, walkIns: 0, exits: 0 }, 6).overMaximum).toBe(false);
    expect(doorPresenceOf({ ticketEntries: 6, walkIns: 1, exits: 0 }, 6).overMaximum).toBe(true);
    expect(doorPresenceOf({ ticketEntries: 6, walkIns: 1, exits: 1 }, 6).overMaximum).toBe(false);
  });

  it("zéro présent n'est pas négatif ; un de moins l'est, et s'affiche à zéro", () => {
    expect(doorPresenceOf({ ticketEntries: 2, walkIns: 0, exits: 2 }, 6)).toMatchObject({
      present: 0,
      negative: false,
    });
    expect(doorPresenceOf({ ticketEntries: 2, walkIns: 0, exits: 3 }, 6)).toMatchObject({
      present: 0,
      negative: true,
    });
  });

  it("des sorties seules : jamais sous zéro, jamais un dépassement", () => {
    expect(doorPresenceOf({ ticketEntries: 0, walkIns: 0, exits: 5 }, 0)).toMatchObject({
      present: 0,
      negative: true,
      overMaximum: false,
    });
  });

  it("un maximum de zéro est un lieu fermé : une seule personne le dépasse", () => {
    expect(doorPresenceOf({ ticketEntries: 0, walkIns: 0, exits: 0 }, 0).overMaximum).toBe(false);
    expect(doorPresenceOf({ ticketEntries: 0, walkIns: 1, exits: 0 }, 0).overMaximum).toBe(true);
  });

  it("le compteur garde les trois totaux bruts, même quand les présents sont rabattus à zéro", () => {
    expect(doorPresenceOf({ ticketEntries: 1, walkIns: 0, exits: 4 }, null)).toMatchObject({
      ticketEntries: 1,
      walkIns: 0,
      exits: 4,
    });
  });
});
