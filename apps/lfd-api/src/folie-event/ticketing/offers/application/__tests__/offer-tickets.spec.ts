import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { OpenSession } from "../../../../programme/channels/index.js";
import { folieEventMails } from "../../../mails/application/__tests__/mail-doubles.js";
import {
  Codes,
  Keys,
  Names,
  NOW,
  openSession,
  Sessions,
  Signer,
  STARTS,
  Stock,
  TICKET_TYPE,
  Tickets,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { SessionFullError } from "../../../seats/domain/seat-errors.js";
import { GuestDesk } from "../../../shared/application/guest-desk.js";
import {
  InvalidOfferError,
  OfferEventClosedError,
  OfferQuotaReachedError,
  OfferTargetNotFoundError,
} from "../../domain/offer-errors.js";
import {
  OfferTicketsCommand,
  OfferTicketsHandler,
  type OfferTicketsPayload,
} from "../offer-tickets.js";
import { SeatedOffer } from "../seated-offer.js";
import { Offered, Offers, Scopes } from "./offer-doubles.js";

const VIP = { ...TICKET_TYPE, id: "t2", name: { fr: "Carré VIP" }, priceCents: 4500 };
/** Une fenêtre de vente fermée depuis la veille : l'offre l'ignore. */
const CLOSED_WINDOW = { salesOpenAt: null, salesCloseAt: new Date(NOW.getTime() - 86_400_000) };

function payload(over: Partial<OfferTicketsPayload> = {}): OfferTicketsPayload {
  return {
    sessionId: "s1",
    ticketTypeId: "t2",
    reason: "artist",
    note: "Le DJ et son ami",
    recipients: [
      { name: "Ana", email: "ana@example.fr", language: "fr", count: 2 },
      { name: "Bob", email: "BOB@example.fr", language: "en", count: 1 },
    ],
    ...over,
  };
}

function scene(open: Partial<OpenSession> = {}, companies: readonly string[] = ["arcs"]) {
  const log: string[] = [];
  const tickets = new Tickets(log);
  const stock = new Stock(log);
  const offers = new Offers(log);
  const journal = new RecordingJournal();
  const { mails, mail } = folieEventMails(new Keys(), new Signer());
  const seated = new SeatedOffer(
    new Sessions(
      log,
      openSession({ ticketTypes: [TICKET_TYPE, { ...VIP, ...CLOSED_WINDOW }], ...open }),
    ),
    new Names(),
    new Offered(log, tickets),
    stock,
    offers,
    tickets,
    new Codes(),
    new FixedIdGenerator(),
    mails,
  );
  const desk = new GuestDesk(new Scopes(companies), new Names(), journal, new DirectUnitOfWork());
  const clock = new FixedClock(NOW);
  const handler = new OfferTicketsHandler(
    desk,
    seated,
    new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
    clock,
  );
  const offer = (sent = payload(), key = "k1") =>
    handler.execute(new OfferTicketsCommand("e1", sent, "staff-1", key));
  return { log, tickets, stock, offers, journal, offer, mail };
}

describe("OfferTicketsHandler — l'e-mail des billets offerts (plan-e2, § 6)", () => {
  it("un e-mail par billet, à son invité, dans sa langue, avec son QR et son lien", async () => {
    const { offer, mail, tickets, offers } = scene();
    await offer();
    expect(
      mail.queued.map(({ template, to, idempotencyKey }) => [template, to, idempotencyKey]),
    ).toEqual(
      tickets.rows.map((ticket, i) => [
        "folie-event.offered",
        i < 2 ? "ana@example.fr" : "bob@example.fr",
        `fe.offered:${ticket.id}`,
      ]),
    );
    expect(mail.queued[2]?.data).toMatchObject({
      locale: "en",
      ticket: { qr: `qr:${tickets.rows[2]?.id ?? ""}` },
      ticketsUrl: `https://fe.test/billets#offer:${offers.rows[2]?.id ?? ""}.ok`,
    });
  });

  it("rejouée sous la même intention, l'offre ne redemande rien", async () => {
    const { offer, mail } = scene();
    await offer();
    await offer();
    expect(mail.queued).toHaveLength(3);
  });

  it("refusée (complète), rien ne part", async () => {
    const { offer, mail } = scene({ session: { ...openSession().session, capacity: 2 } });
    await expect(offer()).rejects.toThrow(SessionFullError);
    expect(mail.queued).toEqual([]);
  });
});

describe("OfferTicketsHandler — offrir des billets", () => {
  it("prend toutes les places d'un coup, puis émet une offre et un billet par place", async () => {
    const { log, tickets, offers, stock, offer } = scene();
    const ids = await offer();
    expect(log).toEqual([
      "séance lue",
      "offres verrouillées",
      "places prises",
      "offres",
      "billets",
    ]);
    expect(stock.taken).toBe(3);
    expect(ids).toEqual(tickets.rows.map(({ id }) => id));
    expect(tickets.rows.map((t) => t.snapshot())).toMatchObject(
      ["ana@example.fr", "ana@example.fr", "bob@example.fr"].map((holderEmail, i) => ({
        holderEmail,
        offerId: offers.rows[i]?.id,
        registrationId: null,
        print: { priceCents: 4500, mention: "invitation", startsAt: STARTS },
      })),
    );
    expect(offers.rows.map((o) => o.snapshot())).toMatchObject(
      ["fr", "fr", "en"].map((language) => ({
        reason: "artist",
        offeredBy: "staff-1",
        valueCents: 4500,
        language,
      })),
    );
  });

  it("ignore la fenêtre de vente et le plafond par adresse, pas la jauge", async () => {
    const ignored = scene({ session: { ...openSession().session, capacity: 3 } });
    await expect(ignored.offer()).resolves.toHaveLength(3);
    const full = scene({ session: { ...openSession().session, capacity: 2 } });
    await expect(full.offer()).rejects.toThrow(SessionFullError);
    expect(full.log).not.toContain("billets");
  });

  it("se journalise sans nommer personne : la soirée, le nombre, le motif, la valeur", async () => {
    const { journal, offer } = scene();
    await offer();
    expect(journal.facts).toEqual([
      {
        type: "folie_event_ticket.offered",
        subjectType: "folie_event_event",
        subjectId: "e1",
        payload: {
          subjectLabel: "Années 80",
          legalEntityId: "arcs",
          legalEntity: "Société arcs",
          count: 3,
          reason: "artist",
          valueCents: 13_500,
        },
      },
    ]);
    expect(JSON.stringify(journal.facts)).not.toMatch(/ana|bob|example/iu);
  });

  it("rejouée avec la même clé, rend les mêmes billets sans rien refaire", async () => {
    const { tickets, offer } = scene();
    const first = await offer();
    await expect(offer()).resolves.toEqual(first);
    expect(tickets.rows).toHaveLength(3);
  });

  it("le quota d'offerts tient, offerts déjà émis compris", async () => {
    const { tickets, offer } = scene({ offerQuota: 4 });
    await offer();
    await expect(offer(payload(), "k2")).rejects.toThrow(OfferQuotaReachedError);
    const one = payload({
      recipients: [{ name: "Cléo", email: "cleo@example.fr", language: "fr", count: 1 }],
    });
    await expect(offer(one, "k4")).resolves.toHaveLength(1);
    expect(tickets.rows).toHaveLength(4);
  });

  it("au seuil exact du quota, l'offre passe ; un billet de plus, refus nommé", async () => {
    const { tickets, offer } = scene({ offerQuota: 4 });
    await offer(); // 3 offerts
    const one = (email: string) =>
      payload({ recipients: [{ name: "Cléo", email, language: "fr", count: 1 }] });
    await expect(offer(one("a@example.fr"), "k2")).resolves.toHaveLength(1);
    await expect(offer(one("b@example.fr"), "k3")).rejects.toThrow(OfferQuotaReachedError);
    expect(tickets.rows).toHaveLength(4);
  });

  it("un offert déjà entré compte encore au quota ; un offert annulé rend sa part", async () => {
    const { tickets, offer } = scene({ offerQuota: 3 });
    await offer();
    const one = payload({
      recipients: [{ name: "Cléo", email: "cleo@example.fr", language: "fr", count: 1 }],
    });
    tickets.rows[0]?.markEntered(NOW, "p1");
    await expect(offer(one, "k2")).rejects.toThrow(OfferQuotaReachedError);
    tickets.rows[1]?.cancelWithEvent(NOW);
    await expect(offer(one, "k3")).resolves.toHaveLength(1);
  });

  it.each([
    ["un événement d'une société hors du mur", scene({}, ["isere"])],
    ["une séance d'un autre événement", scene({ eventId: "e9" })],
  ])("404 pour %s, sans rien prendre", async (_case, { offer, stock }) => {
    await expect(offer()).rejects.toThrow(OfferTargetNotFoundError);
    expect(stock.taken).toBe(0);
  });

  it("404 pour un tarif inconnu", async () => {
    const { offer } = scene();
    await expect(offer(payload({ ticketTypeId: "t9" }))).rejects.toThrow(OfferTargetNotFoundError);
  });

  it("refusé quand l'événement n'est pas en ligne", async () => {
    const { offer, stock } = scene({ status: "closed" });
    await expect(offer()).rejects.toThrow(OfferEventClosedError);
    expect(stock.taken).toBe(0);
  });

  it("une liste mal décrite est refusée entière, avant toute lecture", async () => {
    const { offer, log } = scene();
    const bad = payload({
      recipients: [
        ...payload().recipients,
        { name: "", email: "x@example.fr", language: "fr", count: 1 },
      ],
    });
    await expect(offer(bad)).rejects.toThrow(InvalidOfferError);
    expect(log).toEqual([]);
  });
});
