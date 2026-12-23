import { OfferLinkRepository } from "../../../invitations/domain/ports/offer-link.repository.js";
import { EventMessageRepository } from "../../../messages/domain/ports/event-message.repository.js";
import { Listings } from "../../../resale/application/__tests__/resale-doubles.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import type { RescheduledSession } from "../../../../programme/channels/index.js";
import {
  folieEventMails,
  HoldersFromTickets,
} from "../../../mails/application/__tests__/mail-doubles.js";
import {
  Codes,
  Keys,
  NOW,
  Signer,
  STARTS,
  Tickets,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { Ticket, type TicketPrint } from "../../../tickets/domain/ticket.js";
import { LiveHoldsReader } from "../../domain/ports/live-holds.reader.js";
import { SessionSeatMoves, type SeatMove } from "../../domain/ports/session-seat-moves.js";
import {
  NewCapacityBelowTicketsError,
  PaymentsInFlightError,
  TicketsAlreadyEnteredError,
} from "../../domain/reschedule-errors.js";
import { RescheduledSessionTickets } from "../rescheduled-session-tickets.js";

// Les dates ne se comparent qu'entre elles : le report reçoit son heure.
const NEW_START = new Date("2026-04-03T20:00:00.000Z");

class Holds extends LiveHoldsReader {
  live = 0;
  countOn(): Promise<number> {
    return Promise.resolve(this.live);
  }
}

class Moves extends SessionSeatMoves {
  readonly moves: SeatMove[] = [];
  move(seats: SeatMove): Promise<void> {
    this.moves.push(seats);
    return Promise.resolve();
  }
}

const PRINT: TicketPrint = {
  legalEntityName: "Les Arcs SAS",
  eventTitle: { fr: "Années 80" },
  startsAt: STARTS,
  venueName: "La Terrasse",
  ticketTypeName: { fr: "Plein tarif" },
  priceCents: 1500,
  vatRatePercent: 5.5,
  mention: "paid",
};

function paid(id: string, purchaseId = "p1"): Ticket {
  return Ticket.issueForPurchase({
    id,
    code: `ABCD234${id.slice(-1)}`,
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    purchaseId,
    holderName: "Ana",
    holderEmail: "ana@example.fr",
    print: PRINT,
    issuedAt: NOW,
  });
}

function offered(id: string): Ticket {
  return Ticket.issueAsOffer({
    id,
    code: `EFGH234${id.slice(-1)}`,
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    offerId: "o1",
    holderName: "Léa",
    holderEmail: "lea@example.fr",
    print: { ...PRINT, mention: "invitation", vatRatePercent: null },
    issuedAt: NOW,
  });
}

const REQUEST: RescheduledSession = {
  eventId: "e1",
  legalEntityId: "arcs",
  fromSessionId: "s1",
  to: { sessionId: "s9", startsAt: NEW_START, capacity: 300 },
  venueName: "Le Grand Hall",
  at: NOW,
};

/** Un envoi en cours suit la séance : seul le report l'appelle ici. */
class Messages extends EventMessageRepository {
  readonly followed: (readonly string[])[] = [];
  add(): Promise<void> {
    return Promise.resolve();
  }
  nextToDeliver(): Promise<null> {
    return Promise.resolve(null);
  }
  saveFinish(): Promise<void> {
    return Promise.resolve();
  }
  follow(...move: readonly [string, string, string]): Promise<void> {
    this.followed.push(move);
    return Promise.resolve();
  }
}

/** Un lien d'invitation suit la séance, comme un message en cours. */
class Links extends OfferLinkRepository {
  readonly followed: (readonly string[])[] = [];
  add(): Promise<void> {
    return Promise.resolve();
  }
  sessionOf(): Promise<null> {
    return Promise.resolve(null);
  }
  load(): Promise<null> {
    return Promise.resolve(null);
  }
  saveClosing(): Promise<void> {
    return Promise.resolve();
  }
  offerOf(): Promise<null> {
    return Promise.resolve(null);
  }
  claim(): Promise<void> {
    return Promise.resolve();
  }
  follow(...move: readonly [string, string, string]): Promise<void> {
    this.followed.push(move);
    return Promise.resolve();
  }
}

function scene() {
  const log: string[] = [];
  const tickets = new Tickets(log);
  tickets.rows.push(paid("tk2"), paid("tk3"), offered("tk4"));
  const holds = new Holds();
  const moves = new Moves();
  const { mails, mail } = folieEventMails(new Keys(), new Signer());
  const messages = new Messages();
  const links = new Links();
  const port = new RescheduledSessionTickets(
    tickets,
    new Listings(),
    holds,
    moves,
    new Codes(),
    new FixedIdGenerator("nt"),
    new HoldersFromTickets(tickets),
    mails,
    messages,
    links,
  );
  return { tickets, holds, moves, mail, messages, links, port, log };
}

describe("RescheduledSessionTickets — réémettre les billets d'une séance reportée (plan-e5, § 6.3)", () => {
  it("chaque billet valide passe reporté, un neuf naît sur la nouvelle séance, les places suivent", async () => {
    const { port, tickets, moves, messages, links } = scene();

    expect(await port.reissue(REQUEST)).toBe(3);
    expect(links.followed).toEqual(messages.followed);
    expect(messages.followed).toEqual([
      [REQUEST.legalEntityId, REQUEST.fromSessionId, REQUEST.to.sessionId],
    ]);

    const rows = tickets.rows.map((ticket) => ticket.snapshot());
    expect(
      rows.slice(0, 3).map(({ state, cancellationReason }) => [state, cancellationReason]),
    ).toEqual([
      ["cancelled", "rescheduled"],
      ["cancelled", "rescheduled"],
      ["cancelled", "rescheduled"],
    ]);
    expect(rows.slice(3)).toMatchObject([
      { sessionId: "s9", reissuedFrom: "tk2", purchaseId: "p1", state: "valid" },
      { sessionId: "s9", reissuedFrom: "tk3", purchaseId: "p1", state: "valid" },
      { sessionId: "s9", reissuedFrom: "tk4", offerId: null, reissuedOfferId: "o1" },
    ]);
    expect(rows[3]?.print).toMatchObject({ startsAt: NEW_START, venueName: "Le Grand Hall" });
    expect(moves.moves).toEqual([
      {
        legalEntityId: "arcs",
        eventId: "e1",
        fromSessionId: "s1",
        toSessionId: "s9",
        count: 3,
        capacity: 300,
      },
    ]);
  });

  it("un e-mail par détenteur : ses billets neufs ; payés, le dernier jour pour demander le remboursement", async () => {
    const { port, mail } = scene();

    await port.reissue(REQUEST);

    expect(mail.queued).toMatchObject([
      {
        template: "folie-event.session-rescheduled",
        idempotencyKey: "fe.session-rescheduled:p1:s9",
        data: {
          previousStartsAt: STARTS.toISOString(),
          startsAt: NEW_START.toISOString(),
          venueName: "Le Grand Hall",
          refundUntil: "2026-04-02",
        },
      },
      {
        template: "folie-event.session-rescheduled",
        idempotencyKey: "fe.session-rescheduled:o1:s9",
        data: { refundUntil: null },
      },
    ]);
    expect(mail.queued[0]?.data).toMatchObject({ tickets: [{}, {}] });
  });

  it("refuse tant qu'un paiement est en cours, sans toucher un billet", async () => {
    const { port, holds, tickets, moves } = scene();
    holds.live = 1;

    await expect(port.reissue(REQUEST)).rejects.toThrow(PaymentsInFlightError);
    expect(tickets.rows.every((ticket) => ticket.isValid)).toBe(true);
    expect(moves.moves).toEqual([]);
  });

  it("refuse une séance dont un billet est entré, et une jauge trop petite", async () => {
    const entered = scene();
    entered.tickets.rows[0]?.markEntered(NOW, "door-1");
    await expect(entered.port.reissue(REQUEST)).rejects.toThrow(TicketsAlreadyEnteredError);

    const small = scene();
    await expect(
      small.port.reissue({ ...REQUEST, to: { ...REQUEST.to, capacity: 2 } }),
    ).rejects.toThrow(NewCapacityBelowTicketsError);
    expect(small.tickets.rows).toHaveLength(3);
  });

  it("une séance sans billet valide se reporte sans rien écrire", async () => {
    const { port, tickets, moves, mail } = scene();
    for (const ticket of tickets.rows) {
      ticket.cancelWithEvent(NOW);
    }

    expect(await port.reissue(REQUEST)).toBe(0);
    expect(moves.moves).toEqual([]);
    expect(mail.queued).toEqual([]);
  });
});
