import type request from "supertest";

import type { FolieEventOfferReportView } from "../src/folie-event/ticketing/offers/application/offer.views.js";
import type { OfferTicketsBody } from "../src/folie-event/ticketing/offers/http/offer-payloads.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { EVENT_ROOT, manage } from "./folie-event-scene.js";
import { EVENTS, read, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/**
 * La scène des gestes de l'équipe sur les billets de Folie Event : Paul tient
 * le droit des inscrits et ne gère que « Les Arcs » ; l'admin les gère toutes.
 */
export const PAUL_SUB = "staff-paul";
export const ADMIN_SUB = "staff-e2e";
export const TICKETS_ADMIN = `${EVENT_ROOT}/tickets`;

/** Paul : le droit des inscrits en écriture, sans le programme ; une seule société. */
export async function hirePaul(ctx: E2eContext, companies: readonly string[]): Promise<void> {
  const person = await ctx.prisma.staffUser.create({
    data: {
      firstName: "Paul",
      lastName: "Martin",
      email: "paul@lfc.test",
      role: "communication",
      status: "active",
      auth0Id: PAUL_SUB,
    },
  });
  await ctx.prisma.staffPermissionOverride.create({
    data: {
      staffUserId: person.id,
      resource: "folie_event_guests",
      action: "write",
      effect: "allow",
    },
  });
  await manage(ctx, person.id, companies);
}

type FolieEventOfferRecipient = OfferTicketsBody["recipients"][number];
type OfferFolieEventTicketsPayload = OfferTicketsBody;

export function recipient(
  email: string,
  over: Partial<FolieEventOfferRecipient> = {},
): FolieEventOfferRecipient {
  return { name: "Invitée", email, language: "fr", count: 1, ...over };
}

export function offerBody(
  event: ReadyEvent,
  recipients: readonly FolieEventOfferRecipient[],
  over: Partial<OfferFolieEventTicketsPayload> = {},
): OfferFolieEventTicketsPayload {
  return {
    sessionId: event.sessionId,
    ticketTypeId: event.ticketTypeId,
    reason: "press",
    note: "",
    recipients: [...recipients],
    ...over,
  };
}

export function offer(
  ctx: E2eContext,
  eventId: string,
  sent: OfferFolieEventTicketsPayload,
  sub = ADMIN_SUB,
): request.Test {
  return ctx
    .asSub(sub)
    .post(`${EVENTS}/${eventId}/offered-tickets`)
    .set(INTENT_KEY, freshIntent())
    .send(sent);
}

export async function offered(
  ctx: E2eContext,
  eventId: string,
  sent: OfferFolieEventTicketsPayload,
): Promise<readonly string[]> {
  return jsonBody<{ ticketIds: string[] }>(await offer(ctx, eventId, sent).expect(201)).ticketIds;
}

export async function setQuota(
  ctx: E2eContext,
  eventId: string,
  offerQuota: number | null,
  sub = ADMIN_SUB,
): Promise<request.Response> {
  const { version } = await read(ctx, eventId);
  return ctx.asSub(sub).put(`${EVENTS}/${eventId}/offer-quota`).send({ version, offerQuota });
}

export function report(ctx: E2eContext, eventId: string, sub = ADMIN_SUB): request.Test {
  return ctx.asSub(sub).get(`${EVENTS}/${eventId}/offer-report`);
}

export async function reportOf(
  ctx: E2eContext,
  eventId: string,
): Promise<FolieEventOfferReportView> {
  return jsonBody<FolieEventOfferReportView>(await report(ctx, eventId).expect(200));
}

export function cancelTicket(
  ctx: E2eContext,
  ticketId: string,
  reason = "Doublon",
  sub = ADMIN_SUB,
): request.Test {
  return ctx.asSub(sub).post(`${TICKETS_ADMIN}/${ticketId}/cancel`).send({ reason });
}
