import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { BusinessLedgerAccount } from "../domain/business-ledger-account.js";
import { BusinessAccountCodeTakenError } from "../domain/ledger-errors.js";
import {
  BusinessLedgerAccountRepository,
  BusinessLedgerCodes,
} from "../domain/ports/business-ledger-accounts.ports.js";

/** Ni modifié ni supprimé (déclencheur) : `open` est la seule écriture. */
@Injectable()
export class PrismaBusinessLedgerAccountRepository extends BusinessLedgerAccountRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(legalEntityId: string, siren: string): Promise<BusinessLedgerAccount | null> {
    const row = await this.prisma.folieEventBusinessLedgerAccount.findUnique({
      where: { legalEntityId_siren: { legalEntityId, siren } },
    });
    return row === null ? null : BusinessLedgerAccount.restore(row);
  }

  async open(account: BusinessLedgerAccount): Promise<void> {
    const state = account.toState();
    try {
      await this.prisma.folieEventBusinessLedgerAccount.create({ data: { ...state } });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new BusinessAccountCodeTakenError(state.code);
      }
      throw error;
    }
  }
}

@Injectable()
export class PrismaBusinessLedgerCodes extends BusinessLedgerCodes {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(legalEntityId: string): Promise<ReadonlyMap<string, string>> {
    const rows = await this.prisma.folieEventBusinessLedgerAccount.findMany({
      where: { legalEntityId },
      select: { siren: true, code: true },
    });
    return new Map(rows.map((row) => [row.siren, row.code]));
  }
}
