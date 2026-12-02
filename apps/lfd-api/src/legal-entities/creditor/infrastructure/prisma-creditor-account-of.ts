import { Injectable } from "@nestjs/common";

import { FieldCipher } from "../../../platform/crypto/field-cipher.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  CreditorAccountOf,
  type CreditorAccountView,
} from "../../channels/readings/creditor-account-of.js";
import { toDomain } from "../../entity/infrastructure/legal-entity.mapper.js";
import { printedCreditorOf } from "../domain/services/printed-creditor.js";

/**
 * Adaptateur Prisma du compte créancier imprimable.
 *
 * Il **reconstruit l'agrégat** avant de rendre le compte : ce qui manque pour
 * encaisser n'a qu'une définition, celle de `LegalEntity.missingToCollect`, et
 * les value objects revalident la ligne au passage. Lu dans l'unité de travail
 * de l'appelant : après `CreditorFreeze`, la relecture se fait sous le verrou.
 */
@Injectable()
export class PrismaCreditorAccountOf extends CreditorAccountOf {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
  ) {
    super();
  }

  async of(legalEntityId: string): Promise<CreditorAccountView | null> {
    const row = await this.prisma.legalEntity.findUnique({ where: { id: legalEntityId } });
    if (row === null) {
      return null;
    }
    return { legalEntityId, ...printedCreditorOf(toDomain(row, this.cipher)) };
  }
}
