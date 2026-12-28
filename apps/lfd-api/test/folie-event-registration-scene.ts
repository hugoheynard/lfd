import type request from "supertest";

import { AccessTokens } from "../src/folie-event/ticketing/keys/domain/access-tokens.js";
import type { E2eContext } from "./e2e-harness.js";
import { PUBLIC, type ReadyEvent } from "./folie-event-seats-scene.js";

/** La scène des inscriptions de Folie Event : s'inscrire comme le public, relire ce qui est en base. */
export const TICKETS = "/folie-event/public/tickets";
export const ACCESS_HEADER = "X-Folie-Event-Access-Token";

let visitors = 0;

/**
 * Une IP neuve par visiteur : le seau par IP de la route vit dans la mémoire
 * de l'application, d'un test à l'autre ; deux tests ne s'y gênent pas.
 */
export function nextIp(): string {
  visitors += 1;
  return `10.${String(Math.floor(visitors / 65_536) % 256)}.${String(Math.floor(visitors / 256) % 256)}.${String(visitors % 256)}`;
}

/** Une adresse neuve, pour la même raison : le seau par adresse survit aux tests. */
export function nextEmail(name = "invite"): string {
  visitors += 1;
  return `${name}.${String(visitors)}@example.fr`;
}

export interface RegistrationBody {
  readonly requestId: string;
  readonly sessionId: string;
  readonly email: string;
  readonly name: string;
  readonly language: "fr" | "en";
  readonly lines: readonly { readonly ticketTypeId: string; readonly count: number }[];
}

export function body(event: ReadyEvent, over: Partial<RegistrationBody> = {}): RegistrationBody {
  return {
    requestId: `req-${nextIp()}`,
    sessionId: event.sessionId,
    email: nextEmail(),
    name: "Ana Lopez",
    language: "fr",
    lines: [{ ticketTypeId: event.ticketTypeId, count: 1 }],
    ...over,
  };
}

export function register(
  ctx: E2eContext,
  slug: string,
  sent: RegistrationBody,
  ip = nextIp(),
): request.Test {
  return ctx.http().post(`${PUBLIC}/${slug}/registrations`).set("x-lfc-client-ip", ip).send(sent);
}

/** Le lien d'accès que l'e-mail porte, fabriqué comme l'API le fabrique. */
export async function accessOf(ctx: E2eContext, requestId: string): Promise<string> {
  const row = await ctx.prisma.folieEventRegistration.findUniqueOrThrow({ where: { requestId } });
  return ctx.app.get(AccessTokens, { strict: false }).issue({ kind: "registration", id: row.id });
}

export function myTickets(ctx: E2eContext, token: string): request.Test {
  return ctx.http().get(TICKETS).set("x-lfc-client-ip", nextIp()).set(ACCESS_HEADER, token);
}

export function giveBack(ctx: E2eContext, token: string, ticketId: string): request.Test {
  return ctx
    .http()
    .post(`${TICKETS}/${ticketId}/cancel`)
    .set("x-lfc-client-ip", nextIp())
    .set(ACCESS_HEADER, token);
}

/** Les billets valides d'une séance, comptés en base : les billets font foi pour compter. */
export function validTickets(ctx: E2eContext, sessionId: string, email?: string): Promise<number> {
  return ctx.prisma.folieEventTicket.count({
    where: { sessionId, state: "valid", ...(email === undefined ? {} : { holderEmail: email }) },
  });
}

export async function ticketIdsOf(ctx: E2eContext, requestId: string): Promise<readonly string[]> {
  const row = await ctx.prisma.folieEventRegistration.findUniqueOrThrow({
    where: { requestId },
    include: { tickets: { orderBy: { id: "asc" } } },
  });
  return row.tickets.map(({ id }) => id);
}
