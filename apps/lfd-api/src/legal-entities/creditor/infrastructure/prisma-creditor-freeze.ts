import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { CreditorFreeze } from "../../channels/gestures/creditor-freeze.js";

/**
 * Adaptateur Prisma du gel du titulaire.
 *
 * Deux ordres, dans la transaction de l'appelant (`PrismaService` suit la
 * transaction ambiante) : le verrou de ligne, puis l'écriture conditionnée.
 * `FOR NO KEY UPDATE` et non `FOR UPDATE` : ce dernier entrerait en conflit
 * avec le `FOR KEY SHARE` que Postgres prend à chaque insertion d'une ligne
 * qui vise l'entité, et une frappe bloquerait l'émission des factures.
 *
 * Le `WHERE first_mandate_issued_at IS NULL` fait de la base le seul juge du
 * « premier » : un gel déjà posé ne matche rien, et `version` ne monte qu'au
 * premier gel — une frappe ordinaire ne fait pas échouer une correction
 * d'identité qui la suit.
 */
@Injectable()
export class PrismaCreditorFreeze extends CreditorFreeze {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async markFirstMandateIssued(legalEntityId: string, at: Date): Promise<void> {
    await this.prisma.$queryRaw`
      SELECT "id" FROM "legal_entities"."legal_entities" WHERE "id" = ${legalEntityId} FOR NO KEY UPDATE`;
    await this.prisma.legalEntity.updateMany({
      where: { id: legalEntityId, firstMandateIssuedAt: null },
      data: { firstMandateIssuedAt: at, version: { increment: 1 } },
    });
  }
}
