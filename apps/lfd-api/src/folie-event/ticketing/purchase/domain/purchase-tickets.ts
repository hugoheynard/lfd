import type { OpenSession } from "../../../programme/channels/index.js";
import { SeatClaim, type ReturnedLine } from "../../seats/domain/seat-claim.js";
import type { SeatHold } from "../../selection/domain/seat-hold.js";
import { Ticket } from "../../tickets/domain/ticket.js";
import type { PurchaseSnapshot } from "./purchase.js";

export interface PurchaseTicketsInput {
  readonly purchase: PurchaseSnapshot;
  /** Les gardes payées : une place, un billet, au prix et au taux figés de sa garde. */
  readonly holds: readonly SeatHold[];
  /** Les séances des gardes, lues au programme sous le verrou de l'événement. */
  readonly sessions: ReadonlyMap<string, OpenSession>;
  readonly legalEntityName: string;
  readonly at: Date;
  readonly nextId: () => string;
  readonly nextCode: () => string;
}

/**
 * **Les billets d'une commande payée** (`plan-e4.md`, § 5.4) : un par place
 * gardée, la mention « payé », le prix et le taux de sa garde — jamais le prix
 * du moment. Une garde dont la séance ou le tarif a disparu n'émet rien :
 * l'appelant le vérifie d'abord ({@link missingSessions}).
 */
export function ticketsOfPurchase(input: PurchaseTicketsInput): readonly Ticket[] {
  const { purchase, sessions, legalEntityName, at } = input;
  return input.holds.flatMap((hold) => {
    const open = sessions.get(hold.sessionId);
    const type = open?.ticketTypes.find(({ id }) => id === hold.ticketTypeId);
    if (open === undefined || type === undefined) {
      return [];
    }
    const print = {
      legalEntityName,
      eventTitle: open.title,
      startsAt: open.session.startsAt,
      venueName: open.venueName,
      ticketTypeName: type.name,
      priceCents: hold.unitPriceCents,
      vatRatePercent: hold.vatRatePercent,
      mention: "paid" as const,
    };
    return Array.from({ length: hold.count }, () =>
      Ticket.issueForPurchase({
        id: input.nextId(),
        code: input.nextCode(),
        legalEntityId: purchase.legalEntityId,
        eventId: purchase.eventId,
        sessionId: hold.sessionId,
        ticketTypeId: hold.ticketTypeId,
        purchaseId: purchase.id,
        holderName: purchase.name,
        holderEmail: purchase.email,
        print,
        issuedAt: at,
      }),
    );
  });
}

/** Les gardes dont la séance, ou le tarif, n'est plus au programme. */
export function missingSessions(
  holds: readonly SeatHold[],
  sessions: ReadonlyMap<string, OpenSession>,
): boolean {
  return holds.some((hold) => {
    const open = sessions.get(hold.sessionId);
    return open?.ticketTypes.some(({ id }) => id === hold.ticketTypeId) !== true;
  });
}

/** Les places payées, par tarif : ce qui fait monter le rang de l'échelle. */
export function soldLinesOf(holds: readonly SeatHold[]): readonly ReturnedLine[] {
  const byType = new Map<string, number>();
  for (const { ticketTypeId, count } of holds) {
    byType.set(ticketTypeId, (byType.get(ticketTypeId) ?? 0) + count);
  }
  return [...byType.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([ticketTypeId, count]) => ({ ticketTypeId, count }));
}

/**
 * Les places à reprendre pour des gardes rendues (`plan-e4.md`, § 5.3, le
 * paiement tardif) : une prise par séance, ses tarifs comptés, la capacité et
 * les quotas lus au programme au moment de reprendre. Séances rangées par
 * identifiant, comme toute prise.
 */
export function claimsOfHolds(
  purchase: PurchaseSnapshot,
  holds: readonly SeatHold[],
  sessions: ReadonlyMap<string, OpenSession>,
): readonly SeatClaim[] {
  const bySession = new Map<string, Map<string, number>>();
  for (const { sessionId, ticketTypeId, count } of holds) {
    const types = bySession.get(sessionId) ?? new Map<string, number>();
    types.set(ticketTypeId, (types.get(ticketTypeId) ?? 0) + count);
    bySession.set(sessionId, types);
  }
  return [...bySession.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([sessionId, types]) => {
      const open = sessions.get(sessionId);
      if (open === undefined) {
        return [];
      }
      const lines = [...types.entries()].map(([ticketTypeId, count]) => ({
        ticketTypeId,
        count,
        quota: open.ticketTypes.find(({ id }) => id === ticketTypeId)?.quota ?? null,
      }));
      return [
        SeatClaim.of({
          legalEntityId: purchase.legalEntityId,
          eventId: purchase.eventId,
          sessionId,
          capacity: open.session.capacity,
          lines,
        }),
      ];
    });
}
