import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { addressSeatsUnderLock } from "../../selection/infrastructure/prisma-address-seats.js";
import { AddressTickets } from "../domain/ports/address-tickets.js";

/**
 * Le verrou consultatif sur `(séance, adresse)`, puis le compte : billets
 * valides ou entrés, et places gardées par l'adresse dans ses sélections
 * (`plan-e4.md`, § 5.2) — le même compte que la sélection juge.
 */
@Injectable()
export class PrismaAddressTickets extends AddressTickets {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  heldUnderLock(
    legalEntityId: string,
    sessionId: string,
    email: string,
  ): Promise<ReadonlyMap<string, number>> {
    return addressSeatsUnderLock(this.prisma, {
      legalEntityId,
      sessionId,
      email,
      exceptSelectionId: null,
    });
  }
}
