import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import {
  Names,
  NOW,
  openSession,
  Sessions,
  STARTS,
  Stock,
  Tickets,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { GuestDesk } from "../../../shared/application/guest-desk.js";
import {
  InvalidTicketError,
  TeamTicketNotFoundError,
  TicketAlreadyUsedError,
} from "../../domain/ticket-errors.js";
import { Ticket } from "../../domain/ticket.js";
import { CancelTicketByTeamCommand, CancelTicketByTeamHandler } from "../cancel-ticket-by-team.js";
import { CancelledEventTickets } from "../cancelled-event-tickets.js";

const AFTER_START = new Date(STARTS.getTime() + 3_600_000);

function ticket(id: string, over: { eventId?: string; sessionId?: string } = {}): Ticket {
  return Ticket.issueForRegistration({
    id,
    code: `ABCD234${id.slice(-1)}`,
    legalEntityId: "arcs",
    eventId: over.eventId ?? "e1",
    sessionId: over.sessionId ?? "s1",
    ticketTypeId: "t1",
    registrationId: "r1",
    holderName: "Ana",
    holderEmail: "ana@example.fr",
    print: {
      legalEntityName: "Les Arcs SAS",
      eventTitle: { fr: "Années 80" },
      startsAt: STARTS,
      venueName: "La Terrasse",
      ticketTypeName: { fr: "Entrée libre" },
      priceCents: 0,
      mention: "free",
    },
    issuedAt: NOW,
  });
}

function teamScene(at = NOW, companies: readonly string[] = ["arcs"]) {
  const log: string[] = [];
  const tickets = new Tickets(log);
  tickets.rows.push(ticket("tk2"), ticket("tk3"));
  const stock = new Stock(log);
  stock.taken = 2;
  const journal = new RecordingJournal();
  const desk = new GuestDesk(new Scopes(companies), new Names(), journal, new DirectUnitOfWork());
  const handler = new CancelTicketByTeamHandler(
    desk,
    tickets,
    new Sessions(log, openSession()),
    stock,
    new FixedClock(at),
  );
  const cancel = (ticketId = "tk2", reason = "Doublon") =>
    handler.execute(new CancelTicketByTeamCommand(ticketId, reason, "staff-1"));
  return { log, stock, journal, cancel, tickets };
}

describe("CancelTicketByTeamHandler — l'équipe annule un billet", () => {
  it("avant la séance : annulé, la place revient, le geste se journalise sans nommer qui le tient", async () => {
    const { log, stock, journal, cancel } = teamScene();
    await cancel();
    expect(log).toEqual(["séance lue", "billet annulé", "places rendues"]);
    expect(stock.taken).toBe(1);
    expect(journal.facts).toEqual([
      {
        type: "folie_event_ticket.cancelled",
        subjectType: "folie_event_ticket",
        subjectId: "tk2",
        payload: {
          subjectLabel: "Années 80",
          legalEntityId: "arcs",
          legalEntity: "Société arcs",
          eventId: "e1",
          code: "ABCD2342",
          reason: "Doublon",
          seatReturned: true,
        },
      },
    ]);
    expect(JSON.stringify(journal.facts)).not.toMatch(/ana/iu);
  });

  it("la séance commencée : annulé quand même, la place ne revient pas", async () => {
    const { stock, journal, cancel } = teamScene(AFTER_START);
    await cancel();
    expect(stock.taken).toBe(2);
    expect(journal.facts[0]?.payload).toMatchObject({ seatReturned: false });
  });

  it("refait, ne fait rien et ne se journalise qu'une fois", async () => {
    const { stock, journal, cancel } = teamScene();
    await cancel();
    await cancel();
    expect(stock.taken).toBe(1);
    expect(journal.facts).toHaveLength(1);
  });

  it.each([
    ["un billet inconnu", ["arcs"], "tk9"],
    ["un billet d'une société hors du mur", ["isere"], "tk2"],
  ])("404 pour %s", async (_case, companies, ticketId) => {
    const { stock, cancel } = teamScene(NOW, companies);
    await expect(cancel(ticketId)).rejects.toThrow(TeamTicketNotFoundError);
    expect(stock.taken).toBe(2);
  });

  it("un billet entré ne s'annule plus : refusé, rien n'est journalisé", async () => {
    const { stock, journal, cancel, tickets } = teamScene();
    tickets.rows[0]?.markEntered(NOW, "p1");
    await expect(cancel()).rejects.toThrow(TicketAlreadyUsedError);
    expect(stock.taken).toBe(2);
    expect(journal.facts).toEqual([]);
  });

  it("un motif vide est refusé", async () => {
    const { cancel } = teamScene();
    await expect(cancel("tk2", "  ")).rejects.toThrow(InvalidTicketError);
  });
});

describe("CancelledEventTickets — les billets d'une soirée annulée", () => {
  function eventScene() {
    const log: string[] = [];
    const tickets = new Tickets(log);
    tickets.rows.push(ticket("tk5"), ticket("tk2", { sessionId: "s2" }), ticket("tk3"));
    tickets.rows.push(ticket("tk4", { eventId: "e2" }));
    const stock = new Stock(log);
    stock.taken = 4;
    tickets.rows[2]?.returnByHolder(NOW, STARTS);
    stock.taken = 3;
    return { log, tickets, stock, port: new CancelledEventTickets(tickets, stock) };
  }

  it("annule chaque billet valide de la soirée, puis rend ses places, une remise par séance", async () => {
    const { log, tickets, stock, port } = eventScene();
    await port.cancelAll({ eventId: "e1", legalEntityId: "arcs" }, NOW);
    expect(log).toEqual(["billets annulés", "places rendues", "places rendues"]);
    expect(stock.taken).toBe(1);
    const states = tickets.rows.map((t) => [t.id, t.snapshot().cancellationReason]);
    expect(states).toEqual([
      ["tk5", "event_cancelled"],
      ["tk2", "event_cancelled"],
      ["tk3", "returned_by_holder"],
      ["tk4", null],
    ]);
  });

  it("un billet entré le reste : il dit qui était là", async () => {
    const { tickets, port } = eventScene();
    tickets.rows[0]?.markEntered(NOW, "p1");
    await port.cancelAll({ eventId: "e1", legalEntityId: "arcs" }, NOW);
    expect(tickets.rows[0]?.snapshot()).toMatchObject({ state: "used", cancelledAt: null });
    expect(tickets.rows[1]?.snapshot().state).toBe("cancelled");
  });

  it("soirée aux billets mêlés : seuls les valides rendent leur place, l'entré garde la sienne", async () => {
    // tk5 entré, tk2 (autre séance) valide, tk3 déjà rendu, tk4 d'une autre soirée :
    // 3 places tenues au départ (tk5, tk2, tk4) ; seule celle de tk2 revient.
    const { tickets, stock, log, port } = eventScene();
    tickets.rows[0]?.markEntered(NOW, "p1");
    await port.cancelAll({ eventId: "e1", legalEntityId: "arcs" }, NOW);
    expect(stock.taken).toBe(2);
    expect(log).toEqual(["billets annulés", "places rendues"]);
    expect(tickets.rows.map((t) => t.snapshot().state)).toEqual([
      "used",
      "cancelled",
      "cancelled",
      "valid",
    ]);
    expect(tickets.rows[2]?.snapshot().cancellationReason).toBe("returned_by_holder");
  });

  it("une soirée dont tous les billets sont entrés ou rendus n'écrit rien", async () => {
    const { tickets, stock, log, port } = eventScene();
    tickets.rows[0]?.markEntered(NOW, "p1");
    tickets.rows[1]?.markEntered(NOW, "p2");
    await port.cancelAll({ eventId: "e1", legalEntityId: "arcs" }, NOW);
    expect(log).toEqual([]);
    expect(stock.taken).toBe(3);
  });

  it("refait, ne fait rien", async () => {
    const { log, stock, port } = eventScene();
    await port.cancelAll({ eventId: "e1", legalEntityId: "arcs" }, NOW);
    log.length = 0;
    await port.cancelAll({ eventId: "e1", legalEntityId: "arcs" }, NOW);
    expect(log).toEqual([]);
    expect(stock.taken).toBe(1);
  });
});
