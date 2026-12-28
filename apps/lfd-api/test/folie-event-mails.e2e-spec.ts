/**
 * E2E des **e-mails de Folie Event** (`plan-e2.md`, § 6, lot E2.3), sur le
 * vrai Postgres : chaque geste demande son e-mail dans sa transaction, dans
 * l'espace `folie_event`, au bon destinataire, une seule fois au rejeu — la
 * demande est la ligne `mail.mail_request`, que la boîte d'envoi fera partir.
 */
import { AccessTokens } from "../src/folie-event/ticketing/keys/domain/access-tokens.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { cancelTicket, offerBody, offered, recipient } from "./folie-event-guests-scene.js";
import { linkAccount, paying, sellingEvent, settled } from "./folie-event-purchases-scene.js";
import {
  accessOf,
  body,
  giveBack,
  myTickets,
  nextEmail,
  nextIp,
  register,
  ticketIdsOf,
} from "./folie-event-registration-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import { READY, move, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { TEST_FOLIE_EVENT_SITE_URL, TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const HOUR_MS = 60 * 60 * 1000;

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fem"),
    ],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  ({ arcs } = await eventScene(ctx));
  image = await poster(ctx, 941);
});

async function published(): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, arcs, image);
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

/** Les demandes d'e-mails de Folie Event, dans l'ordre de leur clé. */
async function requests(template?: string) {
  const rows = await ctx.prisma.mailRequest.findMany({
    where: { brand: "folie_event", ...(template === undefined ? {} : { template }) },
    orderBy: { idempotencyKey: "asc" },
  });
  return rows.map(({ template: t, recipient: to, idempotencyKey: key, locale }) => ({
    template: t,
    to,
    key,
    locale,
  }));
}

/** Les données d'une demande, telles que la boîte d'envoi les porte (`mail.requested:<clé>`). */
async function demandOf(key: string): Promise<string> {
  const row = await ctx.prisma.outboxMessage.findUniqueOrThrow({
    where: { key: `mail.requested:${key}` },
  });
  return JSON.stringify(row.payload);
}

function resend(kind: "registrations" | "purchases", id: string, key = freshIntent()) {
  return ctx
    .asSub("staff-e2e")
    .post(`/folie-event/admin/${kind}/${id}/resend`)
    .set(INTENT_KEY, key);
}

describe("Folie Events — l'inscription et ses e-mails", () => {
  it("une inscription demande « vos billets » à son adresse ; rejouée, rien de plus", async () => {
    const event = await published();
    const sent = body(event, { lines: [{ ticketTypeId: event.ticketTypeId, count: 2 }] });
    await register(ctx, event.slug, sent).expect(202);
    await register(ctx, event.slug, sent).expect(202);
    const { id } = await ctx.prisma.folieEventRegistration.findUniqueOrThrow({
      where: { requestId: sent.requestId },
    });
    expect(await requests()).toEqual([
      {
        template: "folie-event.tickets",
        to: sent.email,
        key: `fe.registration:${id}`,
        locale: "fr",
      },
    ]);
    const data = await demandOf(`fe.registration:${id}`);
    expect(data).toContain(`${TEST_FOLIE_EVENT_SITE_URL}/billets#`);
    expect(data).not.toMatch(/iban|bic/iu);
  });

  it("une adresse au maximum : « vous avez déjà vos billets », une fois par demande", async () => {
    const event = await published();
    const email = nextEmail();
    // Le maximum par commande du tarif de la scène est 6.
    const full = body(event, { email, lines: [{ ticketTypeId: event.ticketTypeId, count: 6 }] });
    await register(ctx, event.slug, full).expect(202);
    const more = body(event, { email });
    await register(ctx, event.slug, more).expect(202);
    await register(ctx, event.slug, more).expect(202);
    expect(
      (await requests("folie-event.already-registered")).map(({ to, key }) => [to, key]),
    ).toEqual([[email, `fe.registration-capped:${more.requestId}`]]);
  });

  it("rendre un billet le dit à son détenteur ; refait, rien de plus", async () => {
    const event = await published();
    const sent = body(event);
    await register(ctx, event.slug, sent).expect(202);
    const token = await accessOf(ctx, sent.requestId);
    const [ticketId = ""] = await ticketIdsOf(ctx, sent.requestId);
    await giveBack(ctx, token, ticketId).expect(204);
    await giveBack(ctx, token, ticketId).expect(204);
    expect(
      (await requests("folie-event.ticket-cancelled")).map(({ to, key }) => [to, key]),
    ).toEqual([[sent.email, `fe.cancelled:${ticketId}`]]);
  });

  it("« retrouver mes billets » : toujours 202, un e-mail par adresse et par heure, rien pour une inconnue", async () => {
    const event = await published();
    const sent = body(event);
    await register(ctx, event.slug, sent).expect(202);
    const ask = (email: string) =>
      ctx
        .http()
        .post("/folie-event/public/ticket-links")
        .set("x-lfc-client-ip", nextIp())
        .send({ email, language: "fr" })
        .expect(202);
    await ask(sent.email.toUpperCase());
    await ask(sent.email);
    await ask(nextEmail("inconnue"));
    const links = await requests("folie-event.ticket-links");
    expect(links.map(({ to }) => to)).toEqual([sent.email]);
    expect(links[0]?.key).toMatch(/^fe\.links:[0-9a-f]{64}:\d+$/u);
  });

  it("le rappel de la veille part une fois, pour une inscription faite plus de 24 h avant", async () => {
    const event = await published();
    const sent = body(event);
    await register(ctx, event.slug, sent).expect(202);
    const { printStartsAt } = await ctx.prisma.folieEventTicket.findFirstOrThrow({
      where: { sessionId: event.sessionId },
    });
    clock.set(new Date(printStartsAt.getTime() - 12 * HOUR_MS));
    const sweep = () =>
      ctx
        .http()
        .post("/folie-event/admin/reminders/sweep")
        .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
        .expect(200);
    expect((await sweep()).body).toEqual({
      reminded: 1,
      forgottenRecipients: 0,
      closedListings: 0,
      spaceAlerts: 0,
    });
    expect((await sweep()).body).toEqual({
      reminded: 0,
      forgottenRecipients: 0,
      closedListings: 0,
      spaceAlerts: 0,
    });
    expect((await requests("folie-event.reminder")).map(({ to }) => to)).toEqual([sent.email]);
  });

  it("le balayage du rappel est une porte de machine", async () => {
    await ctx.http().post("/folie-event/admin/reminders/sweep").expect(401);
  });
});

describe("Folie Events — les gestes de l'équipe et leurs e-mails", () => {
  it("offrir : un e-mail par billet, à chaque invité, dans sa langue", async () => {
    const event = await published();
    const ana = nextEmail("ana");
    const bob = nextEmail("bob");
    const ids = await offered(
      ctx,
      event.id,
      offerBody(event, [recipient(ana, { count: 2 }), recipient(bob, { language: "en" })]),
    );
    const sent = await requests("folie-event.offered");
    expect(sent).toHaveLength(3);
    expect(new Set(sent.map(({ key }) => key))).toEqual(
      new Set(ids.map((id) => `fe.offered:${id}`)),
    );
    expect(sent.filter(({ to }) => to === bob).map(({ locale }) => locale)).toEqual(["en"]);
  });

  it("annuler un billet le dit à son détenteur ; annuler la soirée, un e-mail par détenteur", async () => {
    const event = await published();
    const first = body(event, { lines: [{ ticketTypeId: event.ticketTypeId, count: 2 }] });
    const second = body(event);
    await register(ctx, event.slug, first).expect(202);
    await register(ctx, event.slug, second).expect(202);
    const [cancelled = ""] = await ticketIdsOf(ctx, first.requestId);
    await cancelTicket(ctx, cancelled).expect(204);
    expect((await requests("folie-event.ticket-cancelled")).map(({ key }) => key)).toEqual([
      `fe.cancelled:${cancelled}`,
    ]);

    await move(ctx, event.id, "cancel", READY + 1, { reason: "Tempête" }).expect(204);
    const eventCancelled = await requests("folie-event.event-cancelled");
    expect(eventCancelled.map(({ to }) => to).sort()).toEqual([first.email, second.email].sort());
  });

  it("renvoyer les billets : un e-mail par intention, au journal, et le mur tient", async () => {
    const event = await published();
    const sent = body(event);
    await register(ctx, event.slug, sent).expect(202);
    const { id } = await ctx.prisma.folieEventRegistration.findUniqueOrThrow({
      where: { requestId: sent.requestId },
    });
    const key = freshIntent();
    await resend("registrations", id, key).expect(204);
    await resend("registrations", id, key).expect(204);
    expect((await requests("folie-event.tickets")).map(({ key: k }) => k).sort()).toEqual(
      [`fe.registration:${id}`, `fe.resend:${key}`].sort(),
    );
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_event_ticket.resent" },
    });
    expect(facts).toHaveLength(1);
    expect(JSON.stringify(facts[0]?.payload)).not.toContain(sent.email);
    await resend("registrations", "inconnue").expect(404);
  });
});

describe("Folie Events — l'achat et ses e-mails", () => {
  it("un billet payé part par e-mail avec le lien de sa commande, et ce lien ne le rend pas", async () => {
    await linkAccount(ctx, arcs);
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paying(ctx, event, 2);
    await settled(ctx, buyer);
    await settled(ctx, buyer);

    const sent = await requests("folie-event.tickets");
    expect(sent.map(({ key }) => key)).toEqual([`fe.purchase:${buyer.purchaseId}`]);
    const data = await demandOf(`fe.purchase:${buyer.purchaseId}`);
    expect(data).toContain(`${TEST_FOLIE_EVENT_SITE_URL}/billets#p-${buyer.purchaseId}.`);
    expect(data).not.toMatch(/iban|bic/iu);

    const token = ctx.app
      .get(AccessTokens, { strict: false })
      .issue({ kind: "purchase", id: buyer.purchaseId });
    const mine = await myTickets(ctx, token).expect(200);
    const tickets = (mine.body as { tickets: { id: string; mention: string }[] }).tickets;
    expect(tickets.map(({ mention }) => mention)).toEqual(["paid", "paid"]);
    const refused = await giveBack(ctx, token, tickets[0]?.id ?? "").expect(409);
    expect((refused.body as { message: string }).message).toBe(
      "Un billet payé ne se rend pas en ligne : écrivez-nous pour un remboursement.",
    );

    await resend("purchases", buyer.purchaseId).expect(204);
    expect(await requests("folie-event.tickets")).toHaveLength(2);
  });
});
