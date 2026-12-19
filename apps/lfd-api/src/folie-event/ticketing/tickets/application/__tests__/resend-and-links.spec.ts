import {
  OpenableUnitOfWork,
  RecordingMail,
} from "../../../../../mail/channels/requests/__tests__/recording-mail.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  folieEventMails,
  HoldersFromTickets,
  Site,
  UpcomingHoldersFromTickets,
} from "../../../mails/application/__tests__/mail-doubles.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import {
  Keys,
  Names,
  NOW,
  Signer,
  STARTS,
  Tickets,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { GuestDesk } from "../../../shared/application/guest-desk.js";
import { NothingToResendError, ResendTargetNotFoundError } from "../../domain/ticket-errors.js";
import { Ticket } from "../../domain/ticket.js";
import { RequestTicketLinksCommand, RequestTicketLinksHandler } from "../request-ticket-links.js";
import { ResendTicketsCommand, ResendTicketsHandler } from "../resend-tickets.js";

function ticketOf(id: string, registrationId: string, startsAt = STARTS): Ticket {
  return Ticket.issueForRegistration({
    id,
    code: `ABCDEFG${String.fromCharCode(66 + Number(id.slice(-1)))}`,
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
      startsAt,
      venueName: "La Terrasse",
      ticketTypeName: { fr: "Entrée libre" },
      priceCents: 0,
      mention: "free",
    },
    issuedAt: NOW,
  });
}

function resendScene(companies: readonly string[] = ["arcs"]) {
  const tickets = new Tickets([]);
  tickets.rows.push(ticketOf("tk1", "r1"), ticketOf("tk2", "r1"));
  const journal = new RecordingJournal();
  const desk = new GuestDesk(new Scopes(companies), new Names(), journal, new DirectUnitOfWork());
  const { mails, mail } = folieEventMails(new Keys(), new Signer());
  const clock = new FixedClock(NOW);
  const handler = new ResendTicketsHandler(
    desk,
    new HoldersFromTickets(tickets),
    mails,
    new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
  );
  const resend = (id = "r1", key = "k1") =>
    handler.execute(new ResendTicketsCommand({ kind: "registration", id }, "staff-1", key));
  return { tickets, journal, mail, resend };
}

describe("ResendTicketsHandler — renvoyer les billets (plan-e2, § 8.2)", () => {
  it("redemande « vos billets » sous la clé de l'intention, et le journalise sans adresse", async () => {
    const { resend, mail, journal } = resendScene();
    await resend();
    expect(mail.queued).toMatchObject([
      {
        template: "folie-event.tickets",
        to: "ana@example.fr",
        idempotencyKey: "fe.resend:k1",
        data: { tickets: [{ qr: "qr:tk1" }, { qr: "qr:tk2" }] },
      },
    ]);
    expect(journal.facts).toMatchObject([
      {
        type: "folie_event_ticket.resent",
        subjectType: "folie_event_event",
        subjectId: "e1",
        payload: { holderType: "registration", holderId: "r1", count: 2 },
      },
    ]);
    expect(JSON.stringify(journal.facts)).not.toContain("ana@example.fr");
  });

  it("la même intention rejouée ne renvoie rien ; une autre renvoie", async () => {
    const { resend, mail, journal } = resendScene();
    await resend();
    await resend();
    expect(mail.queued).toHaveLength(1);
    await resend("r1", "k2");
    expect(mail.queued.map(({ idempotencyKey }) => idempotencyKey)).toEqual([
      "fe.resend:k1",
      "fe.resend:k2",
    ]);
    expect(journal.facts).toHaveLength(2);
  });

  it("hors du mur, ou inconnue : 404, rien ne part", async () => {
    const outside = resendScene(["autre"]);
    await expect(outside.resend()).rejects.toBeInstanceOf(ResendTargetNotFoundError);
    const unknown = resendScene();
    await expect(unknown.resend("r9")).rejects.toBeInstanceOf(ResendTargetNotFoundError);
    expect([...outside.mail.queued, ...unknown.mail.queued]).toEqual([]);
  });

  it("plus aucun billet valide : refusé, nommé, sans fait au journal", async () => {
    const { resend, tickets, mail, journal } = resendScene();
    for (const ticket of tickets.rows) {
      ticket.returnByHolder(NOW, STARTS);
    }
    await expect(resend()).rejects.toBeInstanceOf(NothingToResendError);
    expect(mail.queued).toEqual([]);
    expect(journal.facts).toEqual([]);
  });
});

function linksScene(site = new Site()) {
  const tickets = new Tickets([]);
  const past = new Date(NOW.getTime() - 86_400_000);
  tickets.rows.push(ticketOf("tk1", "r1"), ticketOf("tk2", "r2"), ticketOf("tk3", "r3", past));
  const unitOfWork = new OpenableUnitOfWork();
  const keys = new Keys();
  const { mails, mail } = folieEventMails(keys, new Signer(), new RecordingMail(unitOfWork), site);
  const handler = new RequestTicketLinksHandler(
    keys,
    new UpcomingHoldersFromTickets(tickets),
    new HoldersFromTickets(tickets),
    mails,
    unitOfWork,
    new FixedClock(NOW),
  );
  return { handler, mail };
}

describe("RequestTicketLinksHandler — retrouver mes billets (plan-e2, § 6)", () => {
  it("un e-mail : les soirées à venir de l'adresse, chacune avec son lien", async () => {
    const { handler, mail } = linksScene();
    await handler.execute(new RequestTicketLinksCommand(" Ana@Example.fr ", "fr"));
    expect(mail.queued).toHaveLength(1);
    expect(mail.queued[0]).toMatchObject({
      template: "folie-event.ticket-links",
      to: "ana@example.fr",
      data: {
        links: [
          { ticketsUrl: "https://fe.test/billets#registration:r1.ok" },
          { ticketsUrl: "https://fe.test/billets#registration:r2.ok" },
        ],
      },
    });
    expect(mail.queued[0]?.idempotencyKey).toMatch(/^fe\.links:[0-9a-f]{64}:\d+$/u);
    expect(mail.queued[0]?.idempotencyKey).not.toContain("ana");
  });

  it("deux demandes dans l'heure ont la même clé : un seul e-mail part", async () => {
    const { handler, mail } = linksScene();
    await handler.execute(new RequestTicketLinksCommand("ana@example.fr", "fr"));
    await handler.execute(new RequestTicketLinksCommand("ana@example.fr", "en"));
    expect(new Set(mail.queued.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(1);
  });

  it("une adresse sans billet, illisible, ou un site sans adresse : rien ne part, et rien ne le dit", async () => {
    const { handler, mail } = linksScene();
    await expect(
      handler.execute(new RequestTicketLinksCommand("bob@example.fr", "fr")),
    ).resolves.toBeUndefined();
    await expect(
      handler.execute(new RequestTicketLinksCommand("pas une adresse", "fr")),
    ).resolves.toBeUndefined();
    const withoutSite = linksScene(new Site(null));
    await withoutSite.handler.execute(new RequestTicketLinksCommand("ana@example.fr", "fr"));
    expect([...mail.queued, ...withoutSite.mail.queued]).toEqual([]);
  });
});
