import { TermsNotAcceptedError } from "../../../terms/domain/terms-errors.js";
import { TermsOfUseDesk } from "../../../terms/application/terms-of-use-desk.js";
import { CurrentTerms } from "../../../terms/application/__tests__/terms-doubles.js";
import {
  OpenableUnitOfWork,
  RecordingMail,
} from "../../../../../mail/channels/requests/__tests__/recording-mail.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { OpenSession, PublishedEvent } from "../../../../programme/channels/index.js";
import { TicketingKeysMissingError } from "../../../keys/domain/key-errors.js";
import {
  folieEventMails,
  HoldersFromTickets,
  SessionHoldersFromTickets,
} from "../../../mails/application/__tests__/mail-doubles.js";
import { SessionFullError } from "../../../seats/domain/seat-errors.js";
import {
  PaidTicketTypeError,
  RegistrationClosedError,
  RegistrationRequestReusedError,
  RegistrationTargetNotFoundError,
} from "../../domain/registration-errors.js";
import { RegisterCommand, RegisterHandler, type RegistrationRequest } from "../register.js";
import { SeatedRegistration } from "../seated-registration.js";
import {
  Addresses,
  Codes,
  Keys,
  Names,
  NOW,
  openSession,
  Published,
  publishedEvent,
  Registrations,
  Sessions,
  Signer,
  STARTS,
  Stock,
  Tickets,
  TICKET_TYPE,
} from "./registration-doubles.js";

interface WorldOptions {
  readonly open?: OpenSession | null;
  readonly event?: PublishedEvent | null;
  readonly keysReady?: boolean;
}

function world(options: WorldOptions = {}) {
  const log: string[] = [];
  const stock = new Stock(log);
  const registrations = new Registrations(log);
  const tickets = new Tickets(log);
  const ready = options.keysReady ?? true;
  const unitOfWork = new OpenableUnitOfWork();
  const keys = new Keys(ready);
  const signer = new Signer(ready);
  const holders = new HoldersFromTickets(tickets);
  const { mails, mail } = folieEventMails(keys, signer, new RecordingMail(unitOfWork));
  const seated = new SeatedRegistration(
    new Sessions(log, options.open === undefined ? openSession() : options.open),
    new Addresses(log, tickets),
    stock,
    registrations,
    tickets,
    new Codes(),
    new FixedIdGenerator("fe"),
    holders,
    mails,
  );
  const terms = new CurrentTerms();
  const handler = new RegisterHandler(
    keys,
    signer,
    registrations,
    new Published(options.event === undefined ? publishedEvent() : options.event),
    new Names(),
    seated,
    new SessionHoldersFromTickets(tickets),
    holders,
    mails,
    new TermsOfUseDesk(terms),
    unitOfWork,
    new FixedClock(NOW),
  );
  return { terms, log, stock, registrations, tickets, handler, mail };
}

function request(over: Partial<RegistrationRequest> = {}): RegistrationRequest {
  return {
    requestId: "req-1",
    sessionId: "s1",
    email: "Ana@Example.fr",
    name: "Ana",
    language: "fr",
    lines: [{ ticketTypeId: "t1", count: 2 }],
    ...over,
  };
}

const register = (handler: RegisterHandler, over: Partial<RegistrationRequest> = {}) =>
  handler.execute(new RegisterCommand("annees-80", request(over)));

describe("RegisterHandler — s'inscrire à une soirée gratuite", () => {
  it("la case des CGU se garde avec l'inscription ; rejouée, elle ne se redemande pas", async () => {
    const { handler, terms, registrations } = world();
    terms.use = "cgu-1";
    await expect(register(handler)).rejects.toThrow(TermsNotAcceptedError);
    await register(handler, { termsVersionId: "cgu-1" });
    terms.use = "cgu-2";
    await expect(register(handler, { termsVersionId: "cgu-1" })).resolves.toBeUndefined();
    const saved = await registrations.byRequestId("req-1");
    expect(saved?.snapshot().termsVersionId).toBe("cgu-1");
  });

  it("prend les places, puis émet l'inscription et un billet par place, dans cet ordre", async () => {
    const { handler, log, registrations, tickets, stock } = world();
    await register(handler);
    expect(log).toEqual([
      "séance lue",
      "adresse verrouillée",
      "places prises",
      "inscription",
      "billets",
    ]);
    expect(stock.taken).toBe(2);
    expect(registrations.rows[0]?.snapshot()).toMatchObject({
      email: "ana@example.fr",
      eventId: "e1",
      sessionId: "s1",
      legalEntityId: "arcs",
    });
    expect(tickets.rows.map((ticket) => ticket.snapshot().print)).toEqual([
      expect.objectContaining({
        legalEntityName: "Société arcs",
        venueName: "La Terrasse",
        mention: "free",
      }),
      expect.objectContaining({ priceCents: 0, ticketTypeName: { fr: "Entrée libre" } }),
    ]);
  });

  it("rejouée avec le même contenu, ne fait rien — même écrite autrement en casse", async () => {
    const { handler, log } = world();
    await register(handler);
    log.length = 0;
    await register(handler, { email: "ANA@example.FR" });
    expect(log).toEqual([]);
  });

  it("le même identifiant pour un autre contenu est refusé, sans rien prendre", async () => {
    const { handler, log } = world();
    await register(handler);
    log.length = 0;
    await expect(register(handler, { lines: [{ ticketTypeId: "t1", count: 1 }] })).rejects.toThrow(
      RegistrationRequestReusedError,
    );
    expect(log).toEqual([]);
  });

  it("sans clés : 503 avant toute lecture, rien n'est écrit", async () => {
    const { handler, log, registrations } = world({ keysReady: false });
    await expect(register(handler)).rejects.toThrow(TicketingKeysMissingError);
    expect(log).toEqual([]);
    expect(registrations.rows).toEqual([]);
  });

  it("une soirée inconnue, ou une séance d'une autre soirée : 404", async () => {
    await expect(register(world({ event: null }).handler)).rejects.toThrow(
      RegistrationTargetNotFoundError,
    );
    await expect(register(world({ open: openSession({ eventId: "e2" }) }).handler)).rejects.toThrow(
      RegistrationTargetNotFoundError,
    );
  });

  it("une séance fermée se refuse avant de verrouiller l'adresse", async () => {
    const { handler, log } = world({ open: openSession({ status: "paused" }) });
    await expect(register(handler)).rejects.toThrow(RegistrationClosedError);
    expect(log).toEqual(["séance lue"]);
  });

  it("un tarif payant est refusé", async () => {
    const paid = openSession({ ticketTypes: [{ ...TICKET_TYPE, priceCents: 1500 }] });
    await expect(register(world({ open: paid }).handler)).rejects.toThrow(PaidTicketTypeError);
  });

  it("complet : 409 pour une adresse déjà inscrite comme pour une autre", async () => {
    const full = openSession({ session: { ...openSession().session, capacity: 4 } });
    const { handler } = world({ open: full });
    await register(handler, { lines: [{ ticketTypeId: "t1", count: 4 }] });
    await expect(
      register(handler, { requestId: "req-2", lines: [{ ticketTypeId: "t1", count: 1 }] }),
    ).rejects.toThrow(SessionFullError);
    await expect(
      register(handler, { requestId: "req-3", email: "bea@example.fr" }),
    ).rejects.toThrow(SessionFullError);
  });

  it("au plafond de l'adresse : la réponse ne change pas, aucune inscription ni aucun billet", async () => {
    const { handler, log, registrations, tickets } = world();
    await register(handler, { lines: [{ ticketTypeId: "t1", count: 3 }] });
    log.length = 0;
    await expect(register(handler, { requestId: "req-2" })).resolves.toBeUndefined();
    // Les places sont prises PUIS jugées : la transaction annulée les rend (prouvé en e2e).
    expect(log).toEqual(["séance lue", "adresse verrouillée", "places prises"]);
    expect(registrations.rows).toHaveLength(1);
    expect(tickets.rows).toHaveLength(3);
  });

  // Le maximum est de 4 par commande : on l'éprouve au billet près, valides ou
  // entrés, jamais « au milieu ».
  it("au seuil exact du plafond, la demande passe ; un billet de plus, elle se tait", async () => {
    const { handler, registrations, tickets } = world();
    await register(handler, { lines: [{ ticketTypeId: "t1", count: 3 }] });
    await register(handler, { requestId: "req-2", lines: [{ ticketTypeId: "t1", count: 1 }] });
    expect(tickets.rows).toHaveLength(4);
    await expect(
      register(handler, { requestId: "req-3", lines: [{ ticketTypeId: "t1", count: 1 }] }),
    ).resolves.toBeUndefined();
    expect(tickets.rows).toHaveLength(4);
    expect(registrations.rows).toHaveLength(2);
  });

  it("des billets déjà entrés comptent encore au plafond : entrer ne libère rien", async () => {
    const { handler, tickets } = world();
    await register(handler, { lines: [{ ticketTypeId: "t1", count: 4 }] });
    for (const ticket of tickets.rows) {
      ticket.markEntered(NOW, "p1");
    }
    await register(handler, { requestId: "req-2", lines: [{ ticketTypeId: "t1", count: 1 }] });
    expect(tickets.rows).toHaveLength(4);
  });

  it("des billets annulés ne comptent plus : l'adresse retrouve son maximum", async () => {
    const { handler, tickets } = world();
    await register(handler, { lines: [{ ticketTypeId: "t1", count: 4 }] });
    for (const ticket of tickets.rows.slice(0, 2)) {
      ticket.returnByHolder(NOW, STARTS);
    }
    await register(handler, { requestId: "req-2", lines: [{ ticketTypeId: "t1", count: 2 }] });
    expect(tickets.rows).toHaveLength(6);
  });

  it("la même demande partie deux fois : la perdante relit la gagnante, et se tait", async () => {
    const { handler, registrations } = world();
    await register(handler);
    // Le premier coup d'œil ne voit rien : l'autre demande n'avait pas encore écrit.
    registrations.blindOnce = true;
    await expect(register(handler)).resolves.toBeUndefined();
    expect(registrations.rows).toHaveLength(1);
  });
});

describe("RegisterHandler — les e-mails de l'inscription (plan-e2, § 6)", () => {
  it("une inscription émise demande « vos billets », dans sa transaction : un QR par billet et le lien", async () => {
    const { handler, mail, registrations, tickets } = world();
    await register(handler);
    const id = registrations.rows[0]?.id ?? "";
    const ticketIds = tickets.rows.map((ticket) => ticket.id);
    expect(mail.queued).toMatchObject([
      {
        template: "folie-event.tickets",
        to: "ana@example.fr",
        idempotencyKey: `fe.registration:${id}`,
        subjects: [{ type: "folie_event_registration", id }],
        data: {
          paid: false,
          locale: "fr",
          ticketsUrl: `https://fe.test/billets#registration:${id}.ok`,
          tickets: ticketIds.map((ticketId) => ({ qr: `qr:${ticketId}` })),
        },
      },
    ]);
  });

  it("rejouée, la demande ne redemande rien", async () => {
    const { handler, mail } = world();
    await register(handler);
    await register(handler);
    expect(mail.queued).toHaveLength(1);
  });

  it("au plafond : « vous avez déjà vos billets », avec le lien de l'inscription qui les tient", async () => {
    const { handler, mail, registrations } = world();
    await register(handler, { lines: [{ ticketTypeId: "t1", count: 4 }] });
    await register(handler, { requestId: "req-2", lines: [{ ticketTypeId: "t1", count: 1 }] });
    const id = registrations.rows[0]?.id ?? "";
    expect(mail.queued.map(({ template, idempotencyKey }) => [template, idempotencyKey])).toEqual([
      ["folie-event.tickets", `fe.registration:${id}`],
      ["folie-event.already-registered", "fe.registration-capped:req-2"],
    ]);
    expect(mail.queued[1]?.data).toMatchObject({
      ticketsUrl: `https://fe.test/billets#registration:${id}.ok`,
    });
  });

  it("refusée (complète), elle n'envoie rien", async () => {
    const full = openSession({ session: { ...openSession().session, capacity: 1 } });
    const { handler, mail } = world({ open: full });
    await expect(register(handler)).rejects.toThrow(SessionFullError);
    expect(mail.queued).toEqual([]);
  });
});
