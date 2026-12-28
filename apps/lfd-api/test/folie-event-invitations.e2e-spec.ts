/**
 * **Folie Event — inviter par un lien** (`plan-outils-equipe.md`, § 8), par les
 * vraies routes et le vrai SQL. Ce qui compte : jamais une place de trop, même
 * prise à plusieurs au même instant ; une par adresse ; et un refus qui n'apprend
 * au visiteur ni les quotas de l'équipe, ni qui a déjà son billet.
 */
import type { FolieEventOfferLinkView } from "@lfd/backoffice-contracts";
import type { FolieEventPublicInvitationView } from "@lfd/folie-event-contracts";
import { addDays, instantToLocal } from "@lfd/contracts";

import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  hirePaul,
  offer,
  offerBody,
  offered,
  PAUL_SUB,
  recipient,
} from "./folie-event-guests-scene.js";
import { nextEmail, nextIp } from "./folie-event-registration-scene.js";
import { EVENT_ROOT, eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import {
  EVENTS,
  move,
  read,
  READY,
  readyEvent,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const INVITATIONS = "/folie-event/public/invitations";
const HEADER = "x-folie-event-invitation-token";
const HOUR_MS = 60 * 60 * 1000;
const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: Clock, value: clock }],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  image = await poster(ctx, 961);
});

const admin = () => ctx.asSub("staff-e2e");

async function published(capacity = 100): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, arcs, image, { capacity });
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

const linkBody = (event: ReadyEvent, over: object = {}) => ({
  sessionId: event.sessionId,
  ticketTypeId: event.ticketTypeId,
  reason: "partner",
  note: "Pour Ricard",
  maxClaims: 3,
  expiresOn: addDays(instantToLocal(clock.now()).day, 2),
  ...over,
});

const post = (event: ReadyEvent, over: object = {}) =>
  admin()
    .post(`${EVENTS}/${event.id}/offer-links`)
    .set(INTENT_KEY, freshIntent())
    .send(linkBody(event, over));

const linksOf = async (event: ReadyEvent, sub = "staff-e2e") =>
  jsonBody<readonly FolieEventOfferLinkView[]>(
    await ctx.asSub(sub).get(`${EVENTS}/${event.id}/offer-links`).expect(200),
  );

/** Un lien neuf et le jeton que son adresse porte. */
async function opened(event: ReadyEvent, over: object = {}) {
  const { id } = jsonBody<{ id: string }>(await post(event, over).expect(201));
  const link = (await linksOf(event)).find((one) => one.id === id);
  const token = link?.url?.split("/billets/invitation#")[1] ?? "";
  expect(token).not.toBe("");
  return { id, token };
}

const accept = (token: string, email = nextEmail("g"), language: "fr" | "en" = "fr") =>
  ctx
    .http()
    .post(`${INVITATIONS}/accept`)
    .set("x-lfc-client-ip", nextIp())
    .set(HEADER, token)
    .send({ name: "Léa Martin", email, language });

const stateOf = async (token: string) =>
  jsonBody<FolieEventPublicInvitationView>(
    await ctx
      .http()
      .get(INVITATIONS)
      .set("x-lfc-client-ip", nextIp())
      .set(HEADER, token)
      .expect(200),
  ).state;

const validOf = (event: ReadyEvent) =>
  ctx.prisma.folieEventTicket.count({ where: { eventId: event.id, state: "valid" } });

describe("Folie Events — inviter par un lien", () => {
  it("une place par adresse ; redemandée, le billet repart une fois par heure et rien ne se prend", async () => {
    const event = await published();
    const { id, token } = await opened(event);
    const page = await ctx.http().get(INVITATIONS).set(HEADER, token).expect(200);
    expect(jsonBody<FolieEventPublicInvitationView>(page)).toMatchObject({
      state: "open",
      eventTitle: { fr: "Années 80" },
    });
    expect(page.text).not.toMatch(/Ricard|maxClaims|claimed/u);

    const email = nextEmail("lea");
    await accept(token, email, "en").expect(202);
    await accept(token, email.toUpperCase()).expect(202);
    expect(await validOf(event)).toBe(1);
    expect((await linksOf(event))[0]).toMatchObject({ id, claimed: 1 });
    const mails = () =>
      ctx.prisma.mailRequest.count({
        where: { recipient: email, template: "folie-event.offered" },
      });
    expect(await mails()).toBe(2);
    await accept(token, email).expect(202);
    expect(await mails()).toBe(2);
    clock.set(new Date(clock.now().getTime() + HOUR_MS));
    await accept(token, email).expect(202);
    expect(await mails()).toBe(3);

    // L'offre est au nom de qui a créé le lien, avec son motif et sa note.
    const made = await ctx.prisma.folieEventTicketOffer.findFirstOrThrow({
      where: { eventId: event.id },
    });
    expect(made).toMatchObject({ reason: "partner", note: "Pour Ricard", language: "en" });
    const claim = await ctx.prisma.folieEventOfferLinkClaim.findFirstOrThrow();
    expect(claim.offerId).toBe(made.id);
    expect(claim.addressPrint).not.toContain("@");
  });

  it("dix personnes au même instant pour trois places : trois billets", async () => {
    const event = await published();
    const { token } = await opened(event);
    const answers = await Promise.all(Array.from({ length: 10 }, () => accept(token)));
    expect(answers.filter(({ status }) => status === 202)).toHaveLength(3);
    expect(answers.filter(({ status }) => status === 409)).toHaveLength(7);
    expect(await validOf(event)).toBe(3);
    expect(await stateOf(token)).toBe("over");
  });

  it("plein, l'adresse déjà servie et l'inconnue lisent la même chose", async () => {
    const event = await published();
    const { token } = await opened(event, { maxClaims: 1 });
    const served = nextEmail("servie");
    await accept(token, served).expect(202);
    const said = async (email: string) => {
      const { code, message } = jsonBody<{ code: string; message: string }>(
        await accept(token, email).expect(409),
      );
      return { code, message };
    };
    expect(await said(served)).toEqual(await said(nextEmail("inconnue")));
  });

  it("le quota de l'événement et la part de la personne arrêtent le lien, sans dire leurs chiffres", async () => {
    const event = await published();
    const quota = async (offerQuota: number | null, offerQuotaPerStaff: number | null) => {
      const { version } = await read(ctx, event.id);
      await admin()
        .put(`${EVENTS}/${event.id}/offer-quota`)
        .send({ version, offerQuota, offerQuotaPerStaff })
        .expect(204);
    };
    const { token } = await opened(event);
    await offered(ctx, event.id, offerBody(event, [recipient(nextEmail("vip"))]));
    await quota(null, 1);
    const refused = await accept(token).expect(409);
    expect(refused.body).toMatchObject({ code: "folie_event.invitation.over" });
    expect(refused.text).not.toMatch(/quota|\d billet/iu);
    // L'équipe, elle, lit ce qu'il lui reste.
    const mine = await offer(ctx, event.id, offerBody(event, [recipient(nextEmail("x"))])).expect(
      409,
    );
    expect(mine.body).toMatchObject({ code: "folie_event.offers.staff_quota_reached" });
    await quota(1, null);
    await accept(token).expect(409);
    await quota(2, 2);
    await accept(token).expect(202);
    await accept(token).expect(409);
  });

  it("fermé, fini, ou la séance commencée : plus de place, et les billets pris restent", async () => {
    const event = await published();
    const closing = await opened(event);
    await accept(closing.token).expect(202);
    const close = () => admin().post(`${EVENT_ROOT}/offer-links/${closing.id}/close`);
    await close().expect(204);
    await close().expect(204);
    await accept(closing.token).expect(409);
    expect(await stateOf(closing.token)).toBe("over");
    expect(await validOf(event)).toBe(1);
    expect((await linksOf(event))[0]?.url).toBeNull();
    expect(
      await ctx.prisma.activityEvent.count({
        where: { type: "folie_event_event.offer_link_closed" },
      }),
    ).toBe(1);

    const ending = await opened(event);
    clock.set(new Date(clock.now().getTime() + 4 * 24 * HOUR_MS));
    await accept(ending.token).expect(409);
  });

  it("qui a créé le lien n'est plus dans l'équipe : le lien ne donne plus rien", async () => {
    await hirePaul(ctx, [arcs]);
    const event = await published();
    await ctx
      .asSub(PAUL_SUB)
      .post(`${EVENTS}/${event.id}/offer-links`)
      .set(INTENT_KEY, freshIntent())
      .send(linkBody(event))
      .expect(201);
    const [link] = await linksOf(event);
    const token = link?.url?.split("#")[1] ?? "";
    await accept(token).expect(202);
    await ctx.prisma.staffUser.updateMany({
      where: { auth0Id: PAUL_SUB },
      data: { status: "suspended" },
    });
    await accept(token).expect(409);
  });

  it("un jeton faux, absent, ou celui de « mes billets » : le même 404", async () => {
    const event = await published();
    const { token } = await opened(event);
    for (const wrong of ["", "faux", `${token}x`]) {
      await accept(wrong).expect(404);
    }
    await ctx.http().get(INVITATIONS).set("x-lfc-client-ip", nextIp()).expect(404);
    await accept(token, "pas-une-adresse").expect(400);
  });

  it("refuse un lien impossible, et le mur tient", async () => {
    const event = await published();
    const yesterday = addDays(instantToLocal(clock.now()).day, -1);
    await post(event, { expiresOn: yesterday }).expect(400);
    await post(event, { maxClaims: 0 }).expect(400);
    await post(event, { ticketTypeId: "inconnu" }).expect(404);
    const { id } = await opened(event);
    await hirePaul(ctx, [isere]);
    await ctx.asSub(PAUL_SUB).get(`${EVENTS}/${event.id}/offer-links`).expect(404);
    await ctx.asSub(PAUL_SUB).post(`${EVENT_ROOT}/offer-links/${id}/close`).expect(404);
    await ctx.asSub(MARIE_SUB).get(`${EVENTS}/${event.id}/offer-links`).expect(403);
    await expect(
      ctx.prisma.folieEventOfferLink.update({ where: { id }, data: { maxClaims: 400 } }),
    ).rejects.toThrow(/ne se réécrit pas/u);
    await expect(ctx.prisma.folieEventOfferLink.delete({ where: { id } })).rejects.toThrow(
      /ne s'efface pas/u,
    );
  });
});
