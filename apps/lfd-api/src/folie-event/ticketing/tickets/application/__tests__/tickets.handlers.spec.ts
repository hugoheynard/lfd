import { EventNotices, type EventNotice } from "../../../../programme/channels/index.js";
import {
  Listings,
  ListingsRead,
  Ranks,
  Resale,
} from "../../../resale/application/__tests__/resale-doubles.js";
import { TicketResaleViews } from "../../../resale/application/ticket-resale-views.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { TicketingKeysMissingError } from "../../../keys/domain/key-errors.js";
import {
  Keys,
  NOW,
  openSession,
  Sessions,
  Signer,
  STARTS,
  Stock,
  Tickets,
} from "../../../registration/application/__tests__/registration-doubles.js";
import {
  OpenableUnitOfWork,
  RecordingMail,
} from "../../../../../mail/channels/requests/__tests__/recording-mail.js";
import {
  folieEventMails,
  HoldersFromTickets,
} from "../../../mails/application/__tests__/mail-doubles.js";
import {
  HolderTicketsReader,
  type HolderTickets,
} from "../../domain/ports/holder-tickets.reader.js";
import {
  PaidTicketNotReturnableError,
  SessionStartedError,
  TicketAlreadyUsedError,
  TicketNotFoundError,
} from "../../domain/ticket-errors.js";
import { Ticket } from "../../domain/ticket.js";
import {
  Decisions,
  PurchaseTicketsFromRows,
} from "../../../refunds/application/__tests__/refund-doubles.js";
import {
  Rules,
  Transfers,
  TransfersRead,
} from "../../../transfer/application/__tests__/transfer-doubles.js";
import { TicketTransferViews } from "../../../transfer/application/ticket-transfer-views.js";
import { ListMyTicketsHandler, ListMyTicketsQuery } from "../list-my-tickets.js";
import { ReturnTicketCommand, ReturnTicketHandler } from "../return-ticket.js";

function ticket(id: string, registrationId = "r1"): Ticket {
  return Ticket.issueForRegistration({
    id,
    code: `ABCD234${id.slice(-1)}`,
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    registrationId,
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

/** La règle du moment, que le billet n'a pas imprimée. */
class Notices extends EventNotices {
  of(): Promise<EventNotice | null> {
    return Promise.resolve({
      minimumAge: 18,
      entryConditions: null,
      partnerLogos: [],
      posterColor: null,
    });
  }
}

/** « Mes billets » sur des ports doublés ; aucune cession tant qu'un test n'en pose pas. */
function listing(reader: HolderTicketsReader, ready = true, transfers = new Transfers()) {
  const views = new TicketTransferViews(
    new TransfersRead(transfers),
    new Rules(),
    new PurchaseTicketsFromRows({ rows: [] }, new Decisions()),
  );
  return new ListMyTicketsHandler(
    new Keys(ready),
    new Signer(ready),
    reader,
    views,
    new TicketResaleViews(
      new Resale(),
      new ListingsRead(new Listings()),
      new Sessions([]),
      new Ranks(),
    ),
    new Notices(),
    new FixedClock(NOW),
  );
}

/** Un autre geste a fait entrer le billet entre la lecture et l'écriture conditionnelle. */
class EnteredMeanwhile extends Tickets {
  private reads = 0;
  override load(ticketId: string): Promise<Ticket | null> {
    this.reads += 1;
    if (this.reads === 1) {
      return super.load(ticketId);
    }
    const entered = ticket(ticketId);
    entered.markEntered(NOW, "p1");
    return Promise.resolve(entered);
  }
  override saveCancellation(_ticket: Ticket): Promise<boolean> {
    return Promise.resolve(false);
  }
}

function paidTicket(id: string, purchaseId = "pu1"): Ticket {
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
    print: {
      ...ticket(id).snapshot().print,
      priceCents: 1500,
      vatRatePercent: 5.5,
      mention: "paid",
    },
    issuedAt: NOW,
  });
}

function returning(at = NOW, make = (log: string[]) => new Tickets(log)) {
  const log: string[] = [];
  const tickets = make(log);
  tickets.rows.push(ticket("tk2"), ticket("tk3", "r2"));
  const stock = new Stock(log);
  stock.taken = 2;
  const unitOfWork = new OpenableUnitOfWork();
  const keys = new Keys();
  const { mails, mail } = folieEventMails(keys, new Signer(), new RecordingMail(unitOfWork));
  const handler = new ReturnTicketHandler(
    keys,
    tickets,
    new Sessions(log, openSession()),
    stock,
    new HoldersFromTickets(tickets),
    mails,
    unitOfWork,
    new FixedClock(at),
  );
  return { log, stock, handler, tickets, mail };
}

describe("ReturnTicketHandler — « je ne viens plus »", () => {
  it("annule le billet, puis rend sa place", async () => {
    const { handler, log, stock } = returning();
    await handler.execute(new ReturnTicketCommand("r1.ok", "tk2"));
    expect(log).toEqual(["séance lue", "billet annulé", "places rendues"]);
    expect(stock.taken).toBe(1);
  });

  it("le billet rendu, son détenteur en est averti dans la même transaction, une fois", async () => {
    const { handler, mail } = returning();
    await handler.execute(new ReturnTicketCommand("r1.ok", "tk2"));
    await handler.execute(new ReturnTicketCommand("r1.ok", "tk2"));
    expect(mail.queued).toMatchObject([
      {
        template: "folie-event.ticket-cancelled",
        to: "ana@example.fr",
        idempotencyKey: "fe.cancelled:tk2",
        subjects: [{ type: "folie_event_ticket", id: "tk2" }],
        data: { by: "holder", paid: false, code: "ABCD2342" },
      },
    ]);
  });

  /**
   * Le jeton d'une commande ouvre ses billets : un billet payé se trouve, et
   * le refus est celui du plan-e4, § 13, point 3 — pas un 404.
   */
  it("un billet payé, ouvert par le jeton de sa commande : refusé, nommé, rien ne change", async () => {
    const { handler, stock, tickets, mail } = returning();
    tickets.rows.push(paidTicket("tk5"));
    const refusal = handler.execute(new ReturnTicketCommand("purchase:pu1.ok", "tk5"));
    await expect(refusal).rejects.toBeInstanceOf(PaidTicketNotReturnableError);
    await expect(
      handler.execute(new ReturnTicketCommand("purchase:pu1.ok", "tk5")),
    ).rejects.toThrow(
      "Un billet payé ne se rend pas en ligne : écrivez-nous pour un remboursement.",
    );
    expect(tickets.rows[2]?.isValid).toBe(true);
    expect(stock.taken).toBe(2);
    expect(mail.queued).toEqual([]);
  });

  it("le jeton d'une commande n'ouvre pas le billet d'une inscription, ni celui d'une autre commande", async () => {
    const { handler, tickets } = returning();
    tickets.rows.push(paidTicket("tk5", "pu2"));
    await expect(
      handler.execute(new ReturnTicketCommand("purchase:pu1.ok", "tk2")),
    ).rejects.toBeInstanceOf(TicketNotFoundError);
    await expect(
      handler.execute(new ReturnTicketCommand("purchase:pu1.ok", "tk5")),
    ).rejects.toBeInstanceOf(TicketNotFoundError);
  });

  it("refait, ne fait rien : la place ne revient qu'une fois", async () => {
    const { handler, stock } = returning();
    await handler.execute(new ReturnTicketCommand("r1.ok", "tk2"));
    await handler.execute(new ReturnTicketCommand("r1.ok", "tk2"));
    expect(stock.taken).toBe(1);
  });

  it.each([
    ["un jeton absent", null, "tk2"],
    ["un jeton faux", "r1.faux", "tk2"],
    ["le billet d'une autre inscription", "r1.ok", "tk3"],
    ["un billet inconnu", "r1.ok", "tk9"],
  ])("%s : le même 404", async (_case, token, ticketId) => {
    const { handler, stock } = returning();
    await expect(handler.execute(new ReturnTicketCommand(token, ticketId))).rejects.toThrow(
      TicketNotFoundError,
    );
    expect(stock.taken).toBe(2);
  });

  it("un billet offert ne se rend par aucun jeton : il n'a pas d'inscription, le même 404", async () => {
    // Un billet d'offre porte `registrationId = null` : aucun lien d'accès ne
    // l'ouvre, et un jeton ne doit pas « égaler » l'absence.
    const { handler, stock, tickets } = returning();
    tickets.rows.push(
      Ticket.issueAsOffer({
        id: "tk4",
        code: "ABCD2344",
        legalEntityId: "arcs",
        eventId: "e1",
        sessionId: "s1",
        ticketTypeId: "t1",
        offerId: "o1",
        holderName: "Ana",
        holderEmail: "ana@example.fr",
        print: { ...ticket("tk4").snapshot().print, priceCents: 4500, mention: "invitation" },
        issuedAt: NOW,
      }),
    );
    await expect(handler.execute(new ReturnTicketCommand("r1.ok", "tk4"))).rejects.toBeInstanceOf(
      TicketNotFoundError,
    );
    expect(tickets.rows[2]?.isValid).toBe(true);
    expect(stock.taken).toBe(2);
  });

  it("refusé : le billet entré, même la séance commencée, dit qu'il est entré", async () => {
    const { handler, stock, tickets } = returning(STARTS);
    tickets.rows[0]?.markEntered(NOW, "p1");
    await expect(handler.execute(new ReturnTicketCommand("r1.ok", "tk2"))).rejects.toBeInstanceOf(
      TicketAlreadyUsedError,
    );
    expect(stock.taken).toBe(2);
  });

  it("un billet entré ne se rend plus : il le dit, la place ne revient pas", async () => {
    const { handler, stock, tickets } = returning();
    tickets.rows[0]?.markEntered(NOW, "p1");
    await expect(handler.execute(new ReturnTicketCommand("r1.ok", "tk2"))).rejects.toThrow(
      TicketAlreadyUsedError,
    );
    expect(stock.taken).toBe(2);
  });

  it("entré pendant le geste : l'écriture conditionnelle perd, et le refus se dit", async () => {
    const { handler, stock } = returning(NOW, (log) => new EnteredMeanwhile(log));
    await expect(handler.execute(new ReturnTicketCommand("r1.ok", "tk2"))).rejects.toThrow(
      TicketAlreadyUsedError,
    );
    expect(stock.taken).toBe(2);
  });

  it("refusé dès le début de la séance", async () => {
    const { handler, stock } = returning(STARTS);
    await expect(handler.execute(new ReturnTicketCommand("r1.ok", "tk2"))).rejects.toThrow(
      SessionStartedError,
    );
    expect(stock.taken).toBe(2);
  });
});

class Reader extends HolderTicketsReader {
  constructor(private readonly found: HolderTickets | null) {
    super();
  }
  of(holder: { readonly kind: string; readonly id: string }): Promise<HolderTickets | null> {
    const own = this.found?.holder;
    return Promise.resolve(own?.kind === holder.kind && own.id === holder.id ? this.found : null);
  }
}

describe("ListMyTicketsHandler — mes billets", () => {
  const cancelled = ticket("tk3");
  cancelled.returnByHolder(NOW, STARTS);
  const found: HolderTickets = {
    holder: { kind: "registration", id: "r1" },
    legalEntityId: "arcs",
    eventId: "e1",
    email: "ana@example.fr",
    holderName: "Ana",
    language: "fr",
    acceptedTermsVersionId: null,
    tickets: [ticket("tk2").snapshot(), cancelled.snapshot()],
  };

  it("rend les billets du jeton, un QR pour chaque billet valide seulement", async () => {
    const handler = listing(new Reader(found));
    const view = await handler.execute(new ListMyTicketsQuery("r1.ok"));
    expect(view.tickets.map(({ id, state, qr }) => ({ id, state, qr }))).toEqual([
      { id: "tk2", state: "valid", qr: "qr:tk2" },
      { id: "tk3", state: "cancelled", qr: null },
    ]);
    expect(JSON.stringify(view)).not.toContain("ana@example.fr");
  });

  it("un billet entré garde son QR, avec l'heure de son entrée", async () => {
    const entered = ticket("tk4");
    entered.markEntered(NOW, "p1");
    const handler = listing(new Reader({ ...found, tickets: [entered.snapshot()] }));
    const view = await handler.execute(new ListMyTicketsQuery("r1.ok"));
    expect(view.tickets).toEqual([
      expect.objectContaining({
        id: "tk4",
        state: "used",
        qr: "qr:tk4",
        enteredAt: NOW.toISOString(),
      }),
    ]);
  });

  it("le jeton d'une commande ouvre ses billets payés, avec leur QR", async () => {
    const paid = paidTicket("tk6");
    const handler = listing(
      new Reader({ ...found, holder: { kind: "purchase", id: "pu1" }, tickets: [paid.snapshot()] }),
    );
    const view = await handler.execute(new ListMyTicketsQuery("purchase:pu1.ok"));
    expect(view.tickets).toEqual([
      expect.objectContaining({ id: "tk6", mention: "paid", qr: "qr:tk6" }),
    ]);
    await expect(handler.execute(new ListMyTicketsQuery("pu1.ok"))).rejects.toThrow(
      TicketNotFoundError,
    );
  });

  it("un jeton faux ou absent : 404", async () => {
    const handler = listing(new Reader(found));
    await expect(handler.execute(new ListMyTicketsQuery("r2.ok"))).rejects.toThrow(
      TicketNotFoundError,
    );
    await expect(handler.execute(new ListMyTicketsQuery(null))).rejects.toThrow(
      TicketNotFoundError,
    );
  });

  it("sans clés : 503", async () => {
    const handler = listing(new Reader(found), false);
    await expect(handler.execute(new ListMyTicketsQuery("r1.ok"))).rejects.toThrow(
      TicketingKeysMissingError,
    );
  });
});
