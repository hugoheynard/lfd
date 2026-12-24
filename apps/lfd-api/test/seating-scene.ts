import type {
  SeatingPlanLookupView,
  SeatingPlanView,
  SeatingTableLayout,
} from "@lfd/backoffice-contracts";
import { addDays } from "@lfd/contracts";
import type { FolieEventGuestLinkView, FolieEventPartyCodeView } from "@lfd/folie-event-contracts";
import type request from "supertest";

import { AccessTokens } from "../src/folie-event/ticketing/keys/domain/access-tokens.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  ACCESS_HEADER,
  body,
  nextEmail,
  nextIp,
  register,
  ticketIdsOf,
} from "./folie-event-registration-scene.js";
import { manage } from "./folie-event-scene.js";
import { EVENTS, move, PARTY_DAY, read, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/** La scène du plan de table : l'admin voit toutes les sociétés, Lise place pour une seule. */
export const ADMIN = "staff-e2e";
export const LISE = "staff-lise";

export const ROOMS = "/seating/rooms";
export const planPath = (sessionId: string) => `/seating/plans/folie_event_session/${sessionId}`;

/** Lise : le droit de placer en écriture, rien d'autre ; ses sociétés seulement. */
export async function hireLise(ctx: E2eContext, companies: readonly string[]): Promise<void> {
  const person = await ctx.prisma.staffUser.create({
    data: {
      firstName: "Lise",
      lastName: "Roux",
      email: "lise@lfc.test",
      role: "communication",
      status: "active",
      auth0Id: LISE,
    },
  });
  await ctx.prisma.staffPermissionOverride.create({
    data: { staffUserId: person.id, resource: "seating_plans", action: "write", effect: "allow" },
  });
  await manage(ctx, person.id, companies);
}

export function table(number: number, seats: number): SeatingTableLayout {
  return {
    number,
    shape: "round",
    xCm: number * 200,
    yCm: 300,
    widthCm: 150,
    lengthCm: 150,
    rotationDeg: 0,
    seats,
    arrangement: "around",
    sections: [],
    closedSeats: [],
    modelId: null,
  };
}

export async function venueOf(ctx: E2eContext, event: ReadyEvent): Promise<string> {
  const row = await ctx.prisma.folieEventEvent.findUniqueOrThrow({ where: { id: event.id } });
  if (row.venueId === null) {
    throw new RangeError("l'événement prêt n'a pas de lieu");
  }
  return row.venueId;
}

export function drawRoom(ctx: E2eContext, venueId: string, sub = ADMIN): request.Test {
  return ctx
    .asSub(sub)
    .post(ROOMS)
    .set(INTENT_KEY, freshIntent())
    .send({
      place: { type: "folie_event_venue", id: venueId },
      name: "Grande salle",
      maxAttendance: null,
      doors: [],
      partitions: [],
      blocks: [],
      widthCm: 2_000,
      lengthCm: 1_000,
    });
}

export const drawSetup = (
  ctx: E2eContext,
  roomId: string,
  name: string,
  tables: readonly SeatingTableLayout[],
  sub = ADMIN,
): request.Test =>
  ctx
    .asSub(sub)
    .post(`${ROOMS}/${roomId}/setups`)
    .set(INTENT_KEY, freshIntent())
    .send({ name, tables });

/** Un espace du lieu et la mise en place choisie ; `null` : sans table. */
export interface LaidRoom {
  readonly roomId: string;
  readonly setupId: string | null;
}

/** Dessine une salle et, s'il y a des tables, la mise en place qui les porte. */
export async function laidRoom(
  ctx: E2eContext,
  venueId: string,
  tables: readonly SeatingTableLayout[],
): Promise<LaidRoom> {
  const roomId = jsonBody<{ id: string }>(await drawRoom(ctx, venueId).expect(201)).id;
  if (tables.length === 0) {
    return { roomId, setupId: null };
  }
  const drawn = await drawSetup(ctx, roomId, "Dîner assis", tables).expect(201);
  return { roomId, setupId: jsonBody<{ id: string }>(drawn).id };
}

/** Dessine la salle du lieu et sa mise en place, puis ouvre le plan de la séance sur sa copie. */
export async function openedPlan(
  ctx: E2eContext,
  event: ReadyEvent,
  tables: readonly SeatingTableLayout[],
): Promise<SeatingPlanView> {
  const laid = await laidRoom(ctx, await venueOf(ctx, event), tables);
  await ctx
    .asSub(ADMIN)
    .post(planPath(event.sessionId))
    .set(INTENT_KEY, freshIntent())
    .send({
      ...laid,
      widthCm: 0,
      lengthCm: 0,
      seatedCategoryIds: [event.ticketTypeId],
    })
    .expect(204);
  return planOf(ctx, event.sessionId);
}

export async function planOf(ctx: E2eContext, sessionId: string): Promise<SeatingPlanView> {
  const response = await ctx.asSub(ADMIN).get(planPath(sessionId)).expect(200);
  const { plan } = jsonBody<SeatingPlanLookupView>(response);
  if (plan === null) {
    throw new RangeError("la séance n'a pas de plan");
  }
  return plan;
}

export const gesture = (ctx: E2eContext, sessionId: string, name: string, sent: object) =>
  ctx
    .asSub(ADMIN)
    .post(`${planPath(sessionId)}/${name}`)
    .set(INTENT_KEY, freshIntent())
    .send(sent);

export interface Booked {
  readonly ref: string;
  readonly tickets: readonly string[];
}

/** Une inscription de `count` billets, telle que le plan la nomme. */
export async function booked(
  ctx: E2eContext,
  event: ReadyEvent,
  name: string,
  count: number,
): Promise<Booked> {
  const sent = body(event, {
    name,
    email: nextEmail(),
    lines: [{ ticketTypeId: event.ticketTypeId, count }],
  });
  await register(ctx, event.slug, sent).expect(202);
  const { id } = await ctx.prisma.folieEventRegistration.findUniqueOrThrow({
    where: { requestId: sent.requestId },
  });
  return { ref: `registration:${id}`, tickets: await ticketIdsOf(ctx, sent.requestId) };
}

/** `convive → "table#place"`, pour tous ceux qui sont assis. */
export function seatsIn(plan: SeatingPlanView): Readonly<Record<string, string>> {
  return Object.fromEntries(
    plan.tables.flatMap(({ number, seatList }) =>
      seatList.flatMap((seat) =>
        seat.guestRef === null
          ? []
          : [[seat.guestRef, `${String(number)}#${String(seat.number)}`] as const],
      ),
    ),
  );
}

export function tableId(plan: SeatingPlanView, number: number): string {
  const found = plan.tables.find((candidate) => candidate.number === number);
  if (found === undefined) {
    throw new RangeError(`table ${String(number)} absente du plan`);
  }
  return found.id;
}

/** Règle le plan pour qu'on y serve un repas : sans cela, aucune allergie ne se recueille. */
export async function serveMeal(ctx: E2eContext, event: ReadyEvent): Promise<void> {
  await ctx
    .asSub(ADMIN)
    .put(`${planPath(event.sessionId)}/settings`)
    .send({ seatedCategoryIds: [event.ticketTypeId], servesMeal: true, guestDeadlineHours: 48 })
    .expect(204);
}

const TICKETS = "/folie-event/public/tickets";
const GUEST = "/folie-event/public/guest";

type Verb = "get" | "post" | "put" | "delete";

function asPublic(ctx: E2eContext, verb: Verb, path: string, header: string, token: string) {
  return ctx.http()[verb](path).set("x-lfc-client-ip", nextIp()).set(header, token);
}

/** L'acheteur, par le lien de ses billets : `buyer(ref)("post", "table/code")`. */
export function buyer(ctx: E2eContext, bookingRef: string) {
  const id = bookingRef.slice("registration:".length);
  const token = ctx.app.get(AccessTokens, { strict: false }).issue({ kind: "registration", id });
  return (verb: Verb, path: string) =>
    asPublic(ctx, verb, `${TICKETS}/${path}`, ACCESS_HEADER, token);
}

/** Le convive, par son lien : `guest(token)("put", "/name")`. */
export function guest(ctx: E2eContext, token: string) {
  return (verb: Verb, path = "") =>
    asPublic(ctx, verb, `${GUEST}${path}`, "X-Folie-Event-Guest-Token", token);
}

/** Refait le lien d'un convive, comme l'acheteur. */
export async function guestLink(
  ctx: E2eContext,
  bookingRef: string,
  ticketId: string,
): Promise<string> {
  const made = await buyer(ctx, bookingRef)("post", `${ticketId}/guest-link`).expect(200);
  return jsonBody<FolieEventGuestLinkView>(made).token;
}

export async function partyCode(ctx: E2eContext, bookingRef: string): Promise<string> {
  const made = await buyer(ctx, bookingRef)("post", "table/code").expect(200);
  return jsonBody<FolieEventPartyCodeView>(made).code;
}

/** L'équipe reporte la séance d'une semaine ; rend la nouvelle. */
export async function rescheduled(ctx: E2eContext, event: ReadyEvent): Promise<string> {
  const paused = await read(ctx, event.id);
  await move(ctx, event.id, "pause", paused.version).expect(204);
  const view = await read(ctx, event.id);
  await ctx
    .asSub(ADMIN)
    .post(`${EVENTS}/${event.id}/sessions/${event.sessionId}/reschedule`)
    .send({
      version: view.version,
      session: {
        day: addDays(PARTY_DAY, 7),
        startTime: "21:00",
        durationMinutes: 240,
        doorsMinutesBefore: 30,
        capacity: 50,
      },
      venueId: view.venue?.id ?? null,
    })
    .expect(204);
  const [moved] = (await read(ctx, event.id)).sessions;
  if (moved === undefined) {
    throw new RangeError("le report a une nouvelle séance");
  }
  return moved.id;
}

/** Reprend le plan de `from` pour la séance `to`. */
export const carry = (ctx: E2eContext, to: string, from: string, sub = ADMIN) =>
  ctx
    .asSub(sub)
    .post(`${planPath(to)}/carry`)
    .set(INTENT_KEY, freshIntent())
    .send({ source: { type: "folie_event_session", id: from } });
