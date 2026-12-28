import type {
  FolieEventEventView,
  FolieEventTicketTypeInput,
  FolieEventTicketTypeView,
} from "@lfd/backoffice-contracts";
import { addDays, instantToLocal } from "@lfd/contracts";

import { OpenSessions } from "../src/folie-event/programme/channels/index.js";
import { SeatStock } from "../src/folie-event/ticketing/seats/domain/ports/seat-stock.js";
import { SeatClaim } from "../src/folie-event/ticketing/seats/domain/seat-claim.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { EVENT_ROOT } from "./folie-event-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/** La scène des places de Folie Event : un événement prêt, et des places prises comme E2.2 les prendra. */
export const EVENTS = `${EVENT_ROOT}/events`;
export const PUBLIC = "/folie-event/public/events";
/** La version d'un événement prêt : né, puis fiche, séances et tarifs. */
export const READY = 4;
export const PARTY_DAY = addDays(instantToLocal(new Date()).day, 30);

const admin = (ctx: E2eContext) => ctx.asSub("staff-e2e");

export interface ReadyEvent {
  readonly id: string;
  readonly slug: string;
  readonly sessionId: string;
  readonly ticketTypeId: string;
}

export interface ReadyOptions {
  readonly capacity?: number;
  readonly quota?: number | null;
  readonly title?: string;
  /** Quand la page s'ouvre ; absent : tout de suite. */
  readonly opensAt?: { readonly day: string; readonly time: string } | null;
}

async function created(ctx: E2eContext, path: string, body: object): Promise<string> {
  const sent = admin(ctx).post(path).set(INTENT_KEY, freshIntent()).send(body);
  return jsonBody<{ id: string }>(await sent.expect(201)).id;
}

export function venue(ctx: E2eContext, legalEntityId: string): Promise<string> {
  return created(ctx, `${EVENT_ROOT}/venues`, {
    legalEntityId,
    name: "La Terrasse",
    address: {
      line1: "Front de neige",
      line2: "",
      postalCode: "73700",
      city: "Bourg",
      countryCode: "FR",
    },
    maxAttendance: 800,
  });
}

export async function read(ctx: E2eContext, id: string): Promise<FolieEventEventView> {
  return jsonBody<FolieEventEventView>(await admin(ctx).get(`${EVENTS}/${id}`).expect(200));
}

/** Un tarif lu, tel qu'un écran le renvoie : l'échelle se règle à part, le taux résolu ne se saisit pas. */
export function resent({
  steps: _steps,
  resolvedVatRatePercent: _resolved,
  ...type
}: FolieEventTicketTypeView): FolieEventTicketTypeInput {
  return type;
}

export const put = (ctx: E2eContext, id: string, part: string, body: object) =>
  admin(ctx).put(`${EVENTS}/${id}/${part}`).send(body);

export const move = (ctx: E2eContext, id: string, gesture: string, version: number, over = {}) =>
  admin(ctx)
    .post(`${EVENTS}/${id}/${gesture}`)
    .send({ version, ...over });

/** Un brouillon complet : fiche, une séance, un tarif gratuit. */
export async function readyEvent(
  ctx: E2eContext,
  legalEntityId: string,
  poster: string,
  options: ReadyOptions = {},
): Promise<ReadyEvent> {
  const title = options.title ?? "Années 80";
  const venueId = await venue(ctx, legalEntityId);
  const id = await created(ctx, EVENTS, {
    legalEntityId,
    title: { fr: title },
    venueId,
    themeId: null,
  });
  const { slug } = await read(ctx, id);
  const details = {
    title: { fr: title },
    text: null,
    slug,
    opensAt: options.opensAt ?? null,
    venueId,
    themeId: null,
  };
  const session = {
    day: PARTY_DAY,
    startTime: "22:00",
    durationMinutes: 300,
    doorsMinutesBefore: 30,
    capacity: options.capacity ?? 50,
  };
  const ticketType = {
    name: { fr: "Entrée libre" },
    priceCents: 0,
    quota: options.quota ?? null,
    maxPerOrder: 6,
    salesOpenAt: null,
    salesCloseAt: null,
  };
  await put(ctx, id, "details", { version: 1, posterUrl: poster, ...details }).expect(204);
  await put(ctx, id, "sessions", { version: 2, sessions: [session] }).expect(204);
  await put(ctx, id, "ticket-types", { version: 3, ticketTypes: [ticketType] }).expect(204);
  const view = await read(ctx, id);
  const [first] = view.sessions;
  const [type] = view.ticketTypes;
  if (first === undefined || type === undefined) {
    throw new RangeError("l'événement prêt n'a ni séance ni tarif");
  }
  return { id, slug, sessionId: first.id, ticketTypeId: type.id };
}

/**
 * Prend `count` places comme l'inscription les prendra : la séance lue au
 * programme (l'événement en partage), puis la jauge, dans une transaction.
 */
export function takeSeats(ctx: E2eContext, sessionId: string, count = 1): Promise<void> {
  const sessions = ctx.app.get(OpenSessions, { strict: false });
  const stock = ctx.app.get(SeatStock, { strict: false });
  return ctx.app.get(UnitOfWork).run(async () => {
    const open = await sessions.of(sessionId);
    if (open === null) {
      throw new RangeError(`séance inconnue : ${sessionId}`);
    }
    await stock.take(
      SeatClaim.of({
        legalEntityId: open.legalEntityId,
        eventId: open.eventId,
        sessionId,
        capacity: open.session.capacity,
        lines: open.ticketTypes.slice(0, 1).map((type) => ({
          ticketTypeId: type.id,
          quota: type.quota,
          count,
        })),
      }),
    );
  });
}

/** Le compteur en base, lu en direct : un e2e regarde dedans. */
export async function takenInBase(ctx: E2eContext, sessionId: string): Promise<number> {
  const row = await ctx.prisma.folieEventSeatStock.findUnique({ where: { sessionId } });
  return row?.taken ?? 0;
}
