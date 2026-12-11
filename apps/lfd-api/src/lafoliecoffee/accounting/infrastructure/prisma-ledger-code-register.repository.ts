import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { currentTransaction } from "../../../platform/database/transaction.store.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import { LedgerCodeRegister, type LedgerAccount } from "../domain/entities/ledger-code-register.js";
import {
  LedgerAccountsReader,
  LedgerCodeRegisterRepository,
} from "../domain/ports/ledger-code-register.repository.js";

/** Un seul verrou pour tout le registre : l'unicité d'un code se juge sur tous les clients. */
const LOCK_KEY = "accounting.ledger_code_register";

/** Demandé hors transaction : relâché aussitôt, il ne protégerait rien. */
export class LedgerCodeRegisterOutsideTransactionError extends TechnicalError {
  constructor() {
    super(
      "accounting.ledger_account.lock_outside_transaction",
      "Le registre des codes comptables se charge pour écriture sous une transaction ouverte : appeler ce port sous UnitOfWork.run.",
    );
  }
}

/**
 * Un code sans SIREN — celui d'un particulier (`payer_kind = 'one_off'`,
 * `plan-facture-libre.md`, § 2.10). Le registre et ses vues ne savent pas
 * encore le lire : l'émission d'une facture libre, qui en inscrit, les
 * élargit dans le même lot. Aucun tel code n'existe avant elle.
 */
export class LedgerAccountWithoutSirenError extends TechnicalError {
  constructor(code: string) {
    super(
      "accounting.ledger_account.without_siren",
      `Le code comptable ${code} n'a pas de SIREN (acheteur ponctuel) et cette version ne sait pas le lire : déployer la version qui émet les factures libres.`,
    );
  }
}

@Injectable()
export class PrismaLedgerAccountsReader extends LedgerAccountsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<readonly LedgerAccount[]> {
    const rows = await this.prisma.payerLedgerAccount.findMany({
      select: { payerCompanyId: true, code: true, sourceName: true, siren: true },
      orderBy: { code: "asc" },
    });
    return rows.map(({ sourceName, siren, ...row }) => {
      if (siren === null) {
        throw new LedgerAccountWithoutSirenError(row.code);
      }
      return { ...row, siren, legalName: sourceName };
    });
  }
}

@Injectable()
export class PrismaLedgerCodeRegisterRepository extends LedgerCodeRegisterRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: LedgerAccountsReader,
  ) {
    super();
  }

  async loadForUpdate(): Promise<LedgerCodeRegister> {
    if (currentTransaction() === undefined) {
      throw new LedgerCodeRegisterOutsideTransactionError();
    }
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${LOCK_KEY}, 0))`;
    return LedgerCodeRegister.of(await this.accounts.all());
  }

  async save(register: LedgerCodeRegister, by: { staffId: string; at: Date }): Promise<void> {
    await this.prisma.payerLedgerAccount.createMany({
      data: register.added.map(({ legalName, ...account }) => ({
        ...account,
        sourceName: legalName,
        assignedAt: by.at,
        assignedByStaffId: by.staffId,
      })),
    });
  }
}
