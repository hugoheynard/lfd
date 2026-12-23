import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { AddressSeats } from "../domain/ports/address-seats.js";
import { emailHashOf, LIVE_HOLD_STATES } from "./selection.mapper.js";

/** Les billets qui comptent au plafond : entrer à la porte ne libère rien (`plan-e3.md`, § 6.3). */
const HELD_TICKET_STATES = ["valid", "used"];

export interface AddressSeatsQuery {
  readonly legalEntityId: string;
  readonly sessionId: string;
  readonly email: string;
  /** La sélection dont les gardes ne comptent pas ; `null` : toutes comptent. */
  readonly exceptSelectionId: string | null;
}

/**
 * **Ce qu'une adresse tient à une séance**, sous le verrou consultatif de
 * l'inscription sur `(séance, adresse)` (`plan-e2.md`, § 5.2) : ses billets
 * valides ou entrés, ceux qu'elle a donnés, et les places de ses gardes `held` ou `paying`. Un seul
 * verrou et un seul compte pour l'inscription et la sélection : deux demandes
 * simultanées de la même adresse, l'une gratuite, l'autre gardée, passent
 * l'une après l'autre et se voient.
 *
 * La clé du verrou est hachée par Postgres (`hashtextextended`) : deux couples
 * différents peuvent rarement tomber sur la même, et ne font alors que
 * s'attendre — jamais se mélanger.
 */
export async function addressSeatsUnderLock(
  prisma: PrismaService,
  { legalEntityId, sessionId, email, exceptSelectionId }: AddressSeatsQuery,
): Promise<ReadonlyMap<string, number>> {
  const key = `folie_event.registration:${sessionId}:${email}`;
  await prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  const tickets = await prisma.folieEventTicket.groupBy({
    by: ["ticketTypeId"],
    where: {
      legalEntityId,
      sessionId,
      holderEmail: email,
      // Donner son billet ne libère rien : sinon une adresse se resservirait sans fin.
      OR: [{ state: { in: HELD_TICKET_STATES } }, { cancellationReason: "transferred" }],
    },
    _count: { _all: true },
  });
  const holds = await prisma.folieEventSeatHold.groupBy({
    by: ["ticketTypeId"],
    where: {
      legalEntityId,
      sessionId,
      emailHash: emailHashOf(email),
      state: { in: [...LIVE_HOLD_STATES] },
      ...(exceptSelectionId === null ? {} : { selectionId: { not: exceptSelectionId } }),
    },
    _sum: { count: true },
  });
  const held = new Map(tickets.map((group) => [group.ticketTypeId, group._count._all]));
  for (const group of holds) {
    const { ticketTypeId } = group;
    held.set(ticketTypeId, (held.get(ticketTypeId) ?? 0) + (group._sum.count ?? 0));
  }
  return held;
}

@Injectable()
export class PrismaAddressSeats extends AddressSeats {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  heldElsewhereUnderLock(input: {
    readonly legalEntityId: string;
    readonly sessionId: string;
    readonly email: string;
    readonly selectionId: string;
  }): Promise<ReadonlyMap<string, number>> {
    return addressSeatsUnderLock(this.prisma, { ...input, exceptSelectionId: input.selectionId });
  }
}
