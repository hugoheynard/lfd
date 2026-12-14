import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { currentTransaction } from "../../../../platform/database/transaction.store.js";
import { SettingsLockOutsideTransactionError } from "../domain/errors/review-safeguard-errors.js";
import { AccountingSettingsLock } from "../domain/ports/accounting-settings.lock.js";

/** La clé consultative : aucune autre ne la porte. */
const SETTINGS_LOCK_KEY = "accounting_review_safeguards";

/**
 * `pg_advisory_xact_lock` sur une clé fixe : il couvre aussi un réglage dont
 * la ligne est absente, que `FOR UPDATE` ne verrouillerait pas. Relâché au
 * `COMMIT` de l'unité de travail.
 */
@Injectable()
export class PrismaAccountingSettingsLock extends AccountingSettingsLock {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hold(): Promise<void> {
    if (currentTransaction() === undefined) {
      throw new SettingsLockOutsideTransactionError();
    }
    await this.prisma
      .$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${SETTINGS_LOCK_KEY}, 0))`;
  }
}
