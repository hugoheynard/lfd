import type request from "supertest";

import { AccessTokens } from "../src/folie-event/ticketing/keys/domain/access-tokens.js";
import { TicketEntries } from "../src/folie-event/ticketing/tickets/domain/ports/ticket-entries.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import type { E2eContext } from "./e2e-harness.js";
import { ACCESS_HEADER, TICKETS, nextIp } from "./folie-event-registration-scene.js";
import { put, read } from "./folie-event-seats-scene.js";

/**
 * **Les demandes de remboursement des acheteurs** (`plan-e5.md`, § 12.5), par
 * les gestes réels : l'équipe règle le délai de l'événement, l'acheteur
 * demande par le lien de ses billets.
 */

/** L'équipe accorde le remboursement à la demande jusqu'à `hours` heures avant la séance. */
export async function allowBuyerRefund(
  ctx: E2eContext,
  eventId: string,
  hours: number | null,
): Promise<void> {
  const { version } = await read(ctx, eventId);
  await put(ctx, eventId, "buyer-refund", { version, buyerRefundHoursBefore: hours }).expect(204);
}

/** Le lien d'accès que l'e-mail de la commande porte, fabriqué comme l'API le fabrique. */
export function purchaseAccess(ctx: E2eContext, purchaseId: string): string {
  return ctx.app.get(AccessTokens, { strict: false }).issue({ kind: "purchase", id: purchaseId });
}

/** L'acheteur demande le remboursement d'un billet, par son lien. */
export function askRefund(ctx: E2eContext, token: string, ticketId: string): request.Test {
  return ctx
    .http()
    .post(`${TICKETS}/${ticketId}/refund-wish`)
    .set("x-lfc-client-ip", nextIp())
    .set(ACCESS_HEADER, token);
}

/** Le billet passe la porte, par l'agrégat et le port de la porte, sous leur verrou. */
export async function enter(
  ctx: E2eContext,
  legalEntityId: string,
  ticketId: string,
  at: Date,
): Promise<void> {
  const entries = ctx.app.get(TicketEntries, { strict: false });
  await ctx.app.get(UnitOfWork, { strict: false }).run(async () => {
    const tickets = await entries.lockWithin([ticketId], legalEntityId);
    for (const ticket of tickets) {
      ticket.markEntered(at, "e2e-passage");
    }
    await entries.saveEntries(tickets);
  });
}
