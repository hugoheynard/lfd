import { addDays, instantToLocal } from "@lfd/contracts";

import { weekdayOf } from "../../src/folie-event/programme/recurring/domain/services/recurring-calendar.js";
import { E2E_STAFF_ID, jsonBody, type E2eContext } from "../e2e-harness.js";
import { company, EVENT_ROOT as ROOT, eventScene, manage, poster } from "../folie-event-scene.js";
import { linkAccount, paying, sellingEvent, settled } from "../folie-event-purchases-scene.js";
import { allowBuyerRefund, askRefund, purchaseAccess } from "../folie-event-refund-wishes-scene.js";
import { body, register } from "../folie-event-registration-scene.js";
import { READY, move, readyEvent } from "../folie-event-seats-scene.js";
import { offerBody, offered, recipient } from "../folie-event-guests-scene.js";
import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { OutboxRelay } from "../../src/platform/outbox/outbox-relay.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

const EVENT = { title: { fr: "Années 80" }, venueId: null, themeId: null };
const ADDRESS = {
  line1: "Front de neige",
  line2: "",
  postalCode: "73700",
  city: "Bourg",
  countryCode: "FR",
};
const THEME = { name: "Années 80", posterUrl: null, text: null };

/** Une société en service, ouverte à l'opérateur ; son identifiant. */
async function managedCompany(ctx: E2eContext, siren: string): Promise<string> {
  const id = await company(ctx, `Société ${siren}`, siren);
  await manage(ctx, E2E_STAFF_ID, [id]);
  return id;
}

/** Une soirée en ligne et un invité : quelqu'un à qui écrire. */
async function writtenTo(ctx: E2eContext, image: number) {
  const legalEntityId = await managedCompany(ctx, "552100554");
  const event = await readyEvent(ctx, legalEntityId, await poster(ctx, image));
  await move(ctx, event.id, "publish", READY).expect(204);
  await offered(ctx, event.id, offerBody(event, [recipient("ana@example.fr")]));
  return event;
}

export const FOLIE_EVENT_SCENARIOS: ScenarioSet = {
  [routeKey("folie-event/programme/venue/http/admin-event-venues.controller.ts", "declare")]:
    async ({ ctx }) => ({
      sub: STAFF,
      path: `${ROOT}/venues`,
      body: {
        legalEntityId: await managedCompany(ctx, "552100554"),
        name: "La Terrasse",
        address: ADDRESS,
        maxAttendance: 800,
      },
    }),
  [routeKey("folie-event/programme/theme/http/admin-event-themes.controller.ts", "declare")]:
    async ({ ctx }) => ({
      sub: STAFF,
      path: `${ROOT}/themes`,
      body: { legalEntityId: await managedCompany(ctx, "552100554"), ...THEME },
    }),
  [routeKey("folie-event/programme/theme/http/admin-event-themes.controller.ts", "duplicate")]:
    async ({ ctx }) => {
      const source = await ctx
        .asSub(STAFF)
        .post(`${ROOT}/themes`)
        .set(INTENT_KEY, freshIntent())
        .send({ legalEntityId: await managedCompany(ctx, "552100554"), ...THEME })
        .expect(201);
      return {
        sub: STAFF,
        path: `${ROOT}/themes/${jsonBody<{ id: string }>(source).id}/duplicate`,
        body: { legalEntityId: await managedCompany(ctx, "732829320") },
      };
    },
  [routeKey(
    "folie-event/programme/recurring/http/admin-recurring-events.controller.ts",
    "declare",
  )]: async ({ ctx }) => {
    const legalEntityId = await managedCompany(ctx, "552100554");
    const venue = await ctx
      .asSub(STAFF)
      .post(`${ROOT}/venues`)
      .set(INTENT_KEY, freshIntent())
      .send({ legalEntityId, name: "La Terrasse", address: ADDRESS, maxAttendance: 800 })
      .expect(201);
    const today = instantToLocal(new Date()).day;
    return {
      sub: STAFF,
      path: `${ROOT}/recurring-events`,
      body: {
        legalEntityId,
        title: { fr: "Les jeudis" },
        venueId: jsonBody<{ id: string }>(venue).id,
        periods: [{ startsOn: today, endsOn: addDays(today, 30) }],
        exceptions: [],
        everyWeeks: 1,
        slots: [
          {
            weekdays: [weekdayOf(today)],
            startTime: "18:00",
            durationMinutes: 240,
            doorsMinutesBefore: 30,
            capacity: 500,
            themeIds: [],
          },
        ],
        opensMinutesBefore: null,
        ticketTypes: [],
      },
    };
  },
  [routeKey("folie-event/programme/event/http/admin-ticketed-events.controller.ts", "draft")]:
    async ({ ctx }) => ({
      sub: STAFF,
      path: `${ROOT}/events`,
      body: { legalEntityId: await managedCompany(ctx, "552100554"), ...EVENT },
    }),
  [routeKey("folie-event/programme/event/http/admin-ticketed-events.controller.ts", "duplicate")]:
    async ({ ctx }) => {
      const legalEntityId = await managedCompany(ctx, "552100554");
      const source = await ctx
        .asSub(STAFF)
        .post(`${ROOT}/events`)
        .set(INTENT_KEY, freshIntent())
        .send({ legalEntityId, ...EVENT })
        .expect(201);
      return {
        sub: STAFF,
        path: `${ROOT}/events/${jsonBody<{ id: string }>(source).id}/duplicate`,
        body: { legalEntityId, day: null, venueId: null },
      };
    },
  [routeKey("folie-event/ticketing/offers/http/admin-offered-tickets.controller.ts", "offer")]:
    async ({ ctx }) => {
      const legalEntityId = await managedCompany(ctx, "552100554");
      const event = await readyEvent(ctx, legalEntityId, await poster(ctx, 938));
      await move(ctx, event.id, "publish", READY).expect(204);
      return {
        sub: STAFF,
        path: `${ROOT}/events/${event.id}/offered-tickets`,
        body: {
          sessionId: event.sessionId,
          ticketTypeId: event.ticketTypeId,
          reason: "press",
          note: "",
          recipients: [{ name: "Ana", email: "ana@example.fr", language: "fr", count: 2 }],
        },
      };
    },
  [routeKey("folie-event/ticketing/invitations/http/admin-offer-links.controller.ts", "open")]:
    async ({ ctx }) => {
      const event = await writtenTo(ctx, 954);
      return {
        sub: STAFF,
        path: `${ROOT}/events/${event.id}/offer-links`,
        body: {
          sessionId: event.sessionId,
          ticketTypeId: event.ticketTypeId,
          reason: "partner",
          note: "",
          maxClaims: 5,
          expiresOn: addDays(instantToLocal(new Date()).day, 2),
        },
      };
    },
  [routeKey("folie-event/ticketing/messages/http/admin-event-messages.controller.ts", "send")]:
    async ({ ctx }) => {
      const event = await writtenTo(ctx, 952);
      return {
        sub: STAFF,
        path: `${ROOT}/events/${event.id}/messages`,
        body: {
          sessionId: event.sessionId,
          fr: { subject: "Portes à 20 h", body: "Bonjour." },
          en: null,
        },
      };
    },
  [routeKey("folie-event/ticketing/messages/http/admin-event-messages.controller.ts", "test")]:
    async ({ ctx }) => {
      const event = await writtenTo(ctx, 953);
      return {
        sub: STAFF,
        path: `${ROOT}/events/${event.id}/messages/test`,
        body: {
          sessionId: event.sessionId,
          fr: { subject: "Portes à 20 h", body: "Bonjour." },
          en: null,
        },
      };
    },
  [routeKey("folie-event/ticketing/door/http/admin-door-accesses.controller.ts", "issue")]: async ({
    ctx,
  }) => {
    const legalEntityId = await managedCompany(ctx, "552100554");
    const event = await readyEvent(ctx, legalEntityId, await poster(ctx, 939));
    await move(ctx, event.id, "publish", READY).expect(204);
    return {
      sub: STAFF,
      path: `${ROOT}/sessions/${event.sessionId}/door-accesses`,
      body: { label: "Porte B" },
      replay: "shown-once",
    };
  },
  [routeKey("folie-event/ticketing/tickets/http/admin-resend.controller.ts", "resendRegistration")]:
    async ({ ctx }) => {
      const legalEntityId = await managedCompany(ctx, "552100554");
      const event = await readyEvent(ctx, legalEntityId, await poster(ctx, 942));
      await move(ctx, event.id, "publish", READY).expect(204);
      const sent = body(event);
      await register(ctx, event.slug, sent).expect(202);
      const { id } = await ctx.prisma.folieEventRegistration.findUniqueOrThrow({
        where: { requestId: sent.requestId },
      });
      return { sub: STAFF, path: `${ROOT}/registrations/${id}/resend` };
    },
  [routeKey("folie-event/ticketing/tickets/http/admin-resend.controller.ts", "resendPurchase")]:
    async ({ ctx }) => {
      const { arcs: legalEntityId } = await eventScene(ctx);
      await linkAccount(ctx, legalEntityId);
      const event = await sellingEvent(ctx, legalEntityId, await poster(ctx, 943), {
        capacity: 10,
      });
      const buyer = await paying(ctx, event, 1);
      await settled(ctx, buyer);
      return { sub: STAFF, path: `${ROOT}/purchases/${buyer.purchaseId}/resend` };
    },
  [routeKey("folie-event/ticketing/refunds/http/admin-purchase-refunds.controller.ts", "refund")]:
    async ({ ctx }) => {
      const { arcs: legalEntityId } = await eventScene(ctx);
      await linkAccount(ctx, legalEntityId);
      const event = await sellingEvent(ctx, legalEntityId, await poster(ctx, 944), {
        capacity: 10,
      });
      const buyer = await paying(ctx, event, 1);
      await settled(ctx, buyer);
      const tickets = await ctx.prisma.folieEventTicket.findMany({
        where: { purchaseId: buyer.purchaseId },
      });
      return {
        sub: STAFF,
        path: `${ROOT}/purchases/${buyer.purchaseId}/refunds`,
        body: { ticketIds: tickets.map(({ id }) => id) },
      };
    },
  [routeKey("folie-event/ticketing/refunds/http/admin-refund-wishes.controller.ts", "validate")]:
    async ({ ctx }) => {
      const { arcs: legalEntityId } = await eventScene(ctx);
      await linkAccount(ctx, legalEntityId);
      const event = await sellingEvent(ctx, legalEntityId, await poster(ctx, 945), {
        capacity: 10,
      });
      await allowBuyerRefund(ctx, event.id, 48);
      const buyer = await paying(ctx, event, 1);
      await settled(ctx, buyer);
      const [ticket] = await ctx.prisma.folieEventTicket.findMany({
        where: { purchaseId: buyer.purchaseId },
      });
      await askRefund(ctx, purchaseAccess(ctx, buyer.purchaseId), ticket?.id ?? "").expect(204);
      const wishes = await ctx.prisma.folieEventRefundWish.findMany({
        where: { purchaseId: buyer.purchaseId },
      });
      return {
        sub: STAFF,
        path: `${ROOT}/refund-wishes/validate`,
        body: { wishIds: wishes.map(({ id }) => id) },
      };
    },
  // Les clés survivent à la remise à zéro : la clé des liens, dont la neuve n'attend
  // pas, laisse la base prête pour un second passage.
  [routeKey("folie-event/ticketing/keys/http/admin-ticketing-keys.controller.ts", "rotate")]: () =>
    Promise.resolve({ sub: STAFF, path: `${ROOT}/ticketing-keys/access_link/rotate` }),
  [routeKey("folie-event/ticketing/keys/http/admin-ticketing-keys.controller.ts", "withdraw")]:
    async ({ ctx }) => {
      const { id } = await ctx.prisma.folieEventTicketingKey.findFirstOrThrow({
        where: { purpose: "access_link", withdrawnAt: null },
      });
      return { sub: STAFF, path: `${ROOT}/ticketing-keys/${id}/withdraw` };
    },
  // Rejoué, un second fichier n'est pas généré, et le premier n'est pas refusé.
  [routeKey("folie-event/ticketing/ledger/http/admin-ledger.controller.ts", "generate")]: async ({
    ctx,
  }) => {
    // Une société qui facture : un payant ne se publie que pour elle.
    const { arcs: legalEntityId } = await eventScene(ctx);
    await linkAccount(ctx, legalEntityId);
    const event = await sellingEvent(ctx, legalEntityId, await poster(ctx, 948), {
      capacity: 10,
    });
    const buyer = await paying(ctx, event, 1);
    await settled(ctx, buyer);
    // L'abonné du fait « payée » émet la facture : la relayer.
    const relay = ctx.app.get(OutboxRelay);
    for (let round = 0; round < 4; round += 1) {
      await relay.sweep();
      await ctx.drain();
    }
    const rate = (ratePercent: number) => ({ ratePercent, account: "706100" });
    await ctx
      .asSub(STAFF)
      .put(`${ROOT}/ledger/settings/${legalEntityId}`)
      .send({
        journalCode: "VEFE",
        personAccount: "FEPART",
        businessAccount: "FEPRO",
        salesAccounts: [rate(20), rate(10), rate(5.5)],
        vatAccounts: [rate(20), rate(10), rate(5.5)],
      })
      .expect(204);
    return { sub: STAFF, path: `${ROOT}/ledger/exports`, body: { legalEntityId } };
  },
};
