import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { CardAccountEntities } from "../domain/entities/card-account-entities.js";
import { CardAccountEntitiesRepository } from "../domain/ports/card-account-entities.repository.js";
import {
  type CardAccountLink,
  EntityCardAccountsReader,
} from "../domain/ports/entity-card-accounts.reader.js";
import type { PaymentAccount } from "../domain/value-objects/payment-account.js";

/**
 * **Les rattachements compte → société**, table `payment.card_account_entity`
 * — l'écrivain unique de la table. Une ligne par paire, jamais modifiée ni
 * effacée (déclencheurs).
 */
@Injectable()
export class PrismaCardAccountEntitiesRepository extends CardAccountEntitiesRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(account: PaymentAccount): Promise<CardAccountEntities> {
    const rows = await this.prisma.cardAccountEntity.findMany({
      where: { account: account.name },
      select: { legalEntityId: true, linkedBy: true, linkedAt: true },
    });
    return CardAccountEntities.restore(account, rows);
  }

  /**
   * `skipDuplicates` : deux rattachements simultanés de la même paire n'en
   * écrivent qu'un, et le second ne lève pas — le geste est idempotent.
   */
  async save(links: CardAccountEntities): Promise<void> {
    const added = links.added;
    if (added.length === 0) {
      return;
    }
    await this.prisma.cardAccountEntity.createMany({
      data: added.map((link) => ({
        account: links.account.name,
        legalEntityId: link.legalEntityId,
        linkedBy: link.linkedBy,
        linkedAt: link.linkedAt,
      })),
      skipDuplicates: true,
    });
  }
}

/** La lecture des comptes d'une société, sur la même table. */
@Injectable()
export class PrismaEntityCardAccountsReader extends EntityCardAccountsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async accountsOf(legalEntityId: string): Promise<readonly string[]> {
    const rows = await this.prisma.cardAccountEntity.findMany({
      where: { legalEntityId },
      select: { account: true },
      orderBy: { account: "asc" },
    });
    return rows.map((row) => row.account);
  }

  links(): Promise<readonly CardAccountLink[]> {
    return this.prisma.cardAccountEntity.findMany({
      select: { account: true, legalEntityId: true, linkedAt: true },
      orderBy: [{ linkedAt: "asc" }, { legalEntityId: "asc" }],
    });
  }
}
