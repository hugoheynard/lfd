import type { TicketHolder } from "../../keys/domain/access-tokens.js";
import { holderOfTicket } from "./ticket-holder.js";
import type { TicketSnapshot } from "./ticket-snapshot.js";

/** Des billets et une personne à prévenir pour eux. */
export interface TicketAudience {
  readonly holder: TicketHolder;
  readonly tickets: readonly TicketSnapshot[];
}

/**
 * **Qui prévenir quand des billets tombent** (`plan-e6.md`, § 5) : chaque
 * détenteur, pour les siens ; et, pour un billet payé puis donné, qui l'a payé —
 * c'est sa carte qu'on rembourse. Dans l'ordre des billets.
 */
export function audienceOf(tickets: readonly TicketSnapshot[]): readonly TicketAudience[] {
  const byHolder = new Map<string, { holder: TicketHolder; tickets: TicketSnapshot[] }>();
  const tell = (holder: TicketHolder, ticket: TicketSnapshot): void => {
    const key = `${holder.kind}:${holder.id}`;
    const known = byHolder.get(key) ?? { holder, tickets: [] };
    known.tickets.push(ticket);
    byHolder.set(key, known);
  };
  for (const ticket of tickets) {
    tell(holderOfTicket(ticket), ticket);
    if (ticket.transferId !== null && ticket.purchaseId !== null) {
      tell({ kind: "purchase", id: ticket.purchaseId }, ticket);
    }
  }
  return [...byHolder.values()];
}
