import type { TicketSnapshot } from "./ticket-snapshot.js";

/** Ce qu'il faut d'un billet pour suivre ses réémissions. */
export type LineageTicket = Pick<TicketSnapshot, "id" | "reissuedFrom" | "cancellationReason">;

/**
 * **Le billet qui tient la place aujourd'hui**, en partant de `ticketId` : le
 * dernier de sa chaîne de reports et de cessions. `rescheduled` : la séance a
 * été reportée depuis ce billet-là — c'est ce qui rend au payeur d'un billet
 * donné le droit de demander son argent (`plan-e6.md`, § 5).
 *
 * @returns `null` : ce billet n'est pas parmi `tickets`.
 */
export function standingFrom<T extends LineageTicket>(
  ticketId: string,
  tickets: readonly T[],
): { readonly ticket: T; readonly rescheduled: boolean } | null {
  const next = new Map(
    tickets.flatMap((ticket) =>
      ticket.reissuedFrom === null ? [] : [[ticket.reissuedFrom, ticket]],
    ),
  );
  let current = tickets.find(({ id }) => id === ticketId);
  if (current === undefined) {
    return null;
  }
  let rescheduled = false;
  for (let after = next.get(current.id); after !== undefined; after = next.get(current.id)) {
    rescheduled ||= current.cancellationReason === "rescheduled";
    // Un billet ne remplace jamais lui-même ni un plus récent (`ticket_reissued_from_key`).
    next.delete(current.id);
    current = after;
  }
  return { ticket: current, rescheduled };
}

/** Ce billet, ou l'un de ceux qu'il remplace, a été réémis par un report. */
export function wasRescheduled(ticketId: string, tickets: readonly LineageTicket[]): boolean {
  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  for (
    let before = byId.get(byId.get(ticketId)?.reissuedFrom ?? "");
    before !== undefined;
    before = byId.get(before.reissuedFrom ?? "")
  ) {
    if (before.cancellationReason === "rescheduled") {
      return true;
    }
    byId.delete(before.id);
  }
  return false;
}
