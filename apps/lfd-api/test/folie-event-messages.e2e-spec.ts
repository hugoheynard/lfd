/**
 * **Folie Event — écrire aux inscrits** (`plan-outils-equipe.md`, § 7), par les
 * vraies routes et le vrai SQL. Ce qui compte : chacun reçoit le message une
 * fois, dans sa langue ; un envoi coupé reprend sans doubler ; qui n'a plus de
 * billet ne reçoit rien ; et rien de ce qui est parti ne se réécrit.
 */
import type {
  FolieEventMessageAudienceView,
  FolieEventSentMessageView,
  WriteFolieEventMessagePayload,
} from "@lfd/backoffice-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { hirePaul, offerBody, offered, PAUL_SUB, recipient } from "./folie-event-guests-scene.js";
import { accessOf, body, giveBack, nextEmail, register } from "./folie-event-registration-scene.js";
import { eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import { EVENTS, move, READY, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const TEMPLATE = "folie-event.team-message";
let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  image = await poster(ctx, 951);
});

const admin = () => ctx.asSub("staff-e2e");
const text = (event: ReadyEvent): WriteFolieEventMessagePayload => ({
  sessionId: event.sessionId,
  fr: { subject: "Portes à 20 h", body: "Bonjour.\n\nÀ samedi !" },
  en: { subject: "Doors at 8 pm", body: "Hello." },
});

async function published(company = arcs, capacity = 100): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, company, image, { capacity });
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

const send = (event: ReadyEvent, key = freshIntent(), sent: object = text(event)) =>
  admin().post(`${EVENTS}/${event.id}/messages`).set(INTENT_KEY, key).send(sent);

const sweep = async () =>
  (
    await ctx
      .http()
      .post("/folie-event/admin/messages/sweep")
      .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
      .expect(200)
  ).body as { requested: number };

const mails = () =>
  ctx.prisma.mailRequest.findMany({
    where: { template: TEMPLATE },
    orderBy: { recipient: "asc" },
    select: { recipient: true, locale: true, idempotencyKey: true },
  });

const messagesOf = async (event: ReadyEvent) =>
  jsonBody<readonly FolieEventSentMessageView[]>(
    await admin().get(`${EVENTS}/${event.id}/messages`).expect(200),
  );

describe("Folie Events — écrire aux inscrits", () => {
  it("chaque adresse une fois, dans sa langue ; qui a rendu son billet ne reçoit rien", async () => {
    const event = await published();
    const [ana, gone, guest] = [nextEmail("a"), nextEmail("b"), nextEmail("c")];
    await register(ctx, event.slug, body(event, { email: ana })).expect(202);
    await register(ctx, event.slug, body(event, { email: ana })).expect(202);
    const left = body(event, { email: gone });
    await register(ctx, event.slug, left).expect(202);
    await offered(ctx, event.id, offerBody(event, [recipient(guest, { language: "en" })]));
    const ticket = await ctx.prisma.folieEventTicket.findFirstOrThrow({
      where: { holderEmail: gone },
    });
    await giveBack(ctx, await accessOf(ctx, left.requestId), ticket.id).expect(204);

    const audience = await admin()
      .get(`${EVENTS}/${event.id}/messages/audience`)
      .query({ sessionId: event.sessionId })
      .expect(200);
    expect(jsonBody<FolieEventMessageAudienceView>(audience)).toMatchObject({
      addresses: 2,
      inEnglish: 1,
    });

    const key = freshIntent();
    const first = jsonBody<{ id: string }>(await send(event, key).expect(201));
    expect(jsonBody<{ id: string }>(await send(event, key).expect(201))).toEqual(first);
    // Le geste n'envoie rien : c'est le balayage.
    expect(await mails()).toEqual([]);
    expect((await messagesOf(event))[0]).toMatchObject({ requested: 0, finishedAt: null });

    expect(await sweep()).toEqual({ requested: 2 });
    expect(await sweep()).toEqual({ requested: 0 });
    const sent = await mails();
    expect(sent.map(({ recipient: to, locale }) => [to, locale])).toEqual([
      [ana, "fr"],
      [guest, "en"],
    ]);
    expect(JSON.stringify(sent.map(({ idempotencyKey }) => idempotencyKey))).not.toContain("@");
    const [message, ...others] = await messagesOf(event);
    expect(others).toEqual([]);
    expect(message).toMatchObject({ id: first.id, requested: 2, fr: text(event).fr });
    expect(message?.finishedAt).not.toBeNull();
    expect(message?.sentBy).not.toBeNull();

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_event_event.message_sent" },
    });
    expect(facts.map(({ payload }) => payload)).toEqual([
      expect.objectContaining({ subject: "Portes à 20 h", addresses: 2, legalEntityId: arcs }),
    ]);
  });

  it("plus de cent adresses : la suite part au passage d'après, sans doubler, deux passages à la fois compris", async () => {
    const event = await published(arcs, 200);
    const guests = Array.from({ length: 105 }, () => recipient(nextEmail("n")));
    await offered(ctx, event.id, offerBody(event, guests));
    await send(event).expect(201);
    expect(await sweep()).toEqual({ requested: 100 });
    expect((await messagesOf(event))[0]).toMatchObject({ requested: 100, finishedAt: null });
    const together = await Promise.all([sweep(), sweep()]);
    expect(together.reduce((sum, { requested }) => sum + requested, 0)).toBe(5);
    const to = (await mails()).map(({ recipient: address }) => address);
    expect(to).toHaveLength(105);
    expect(new Set(to).size).toBe(105);
  });

  it("l'essai ne part qu'à qui l'écrit", async () => {
    const event = await published();
    await register(ctx, event.slug, body(event)).expect(202);
    const path = `${EVENTS}/${event.id}/messages/test`;
    await admin().post(path).set(INTENT_KEY, freshIntent()).send(text(event)).expect(204);
    const sent = await mails();
    expect(sent.map(({ locale }) => locale).sort()).toEqual(["en", "fr"]);
    const staff = await ctx.prisma.staffUser.findMany({ select: { email: true } });
    expect(staff.map(({ email }) => email)).toContain(sent[0]?.recipient);
    expect(await messagesOf(event)).toEqual([]);
  });

  it("refuse sans inscrit, hors ligne, ou un texte impossible", async () => {
    const event = await published();
    await send(event).expect(409);
    await register(ctx, event.slug, body(event)).expect(202);
    await send(event, freshIntent(), { ...text(event), fr: { subject: "", body: "x" } }).expect(
      400,
    );
    const draft = await readyEvent(ctx, arcs, image, { title: "Brouillon" });
    await send(draft).expect(409);
    await send(event, freshIntent(), text(draft)).expect(404);
  });

  it("un droit à part, le mur des sociétés, et une porte de machine", async () => {
    await hirePaul(ctx, [arcs]);
    const theirs = await published(isere);
    // Le droit des inscrits ne suffit pas à leur écrire.
    await ctx.asSub(PAUL_SUB).get(`${EVENTS}/${theirs.id}/messages`).expect(403);
    await ctx.asSub(MARIE_SUB).get(`${EVENTS}/${theirs.id}/messages`).expect(403);
    await admin().get(`${EVENTS}/inconnu/messages`).expect(404);
    await ctx.http().post("/folie-event/admin/messages/sweep").expect(401);
  });

  it("la base refuse de réécrire ou d'effacer un message parti", async () => {
    const event = await published();
    await register(ctx, event.slug, body(event)).expect(202);
    const { id } = jsonBody<{ id: string }>(await send(event).expect(201));
    await expect(
      ctx.prisma.folieEventEventMessage.update({ where: { id }, data: { bodyFr: "Autre" } }),
    ).rejects.toThrow(/ne se réécrit pas/u);
    await expect(ctx.prisma.folieEventEventMessage.delete({ where: { id } })).rejects.toThrow(
      /ne s'efface pas/u,
    );
  });
});
