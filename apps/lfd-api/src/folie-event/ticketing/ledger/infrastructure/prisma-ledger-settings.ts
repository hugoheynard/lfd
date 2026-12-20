import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  CorruptedRecordError,
  isUniqueViolation,
} from "../../../../platform/database/json-columns.js";
import type { RateAccount } from "../domain/ledger-codes.js";
import { LedgerJournalTakenError } from "../domain/ledger-errors.js";
import { LedgerSettings, type LedgerSettingsState } from "../domain/ledger-settings.js";
import {
  LedgerSettingsReader,
  LedgerSettingsRepository,
} from "../domain/ports/ledger-settings.ports.js";

const rateAccountsSchema = z.array(z.object({ ratePercent: z.number(), account: z.string() }));

interface SettingsRow {
  readonly legalEntityId: string;
  readonly journalCode: string;
  readonly personAccount: string;
  readonly businessAccount: string;
  readonly salesAccounts: unknown;
  readonly vatAccounts: unknown;
  readonly updatedAt: Date;
  readonly updatedByStaffId: string;
}

function rateAccountsOf(value: unknown, field: string): readonly RateAccount[] {
  const parsed = rateAccountsSchema.safeParse(value);
  if (!parsed.success) {
    throw new CorruptedRecordError(`folie_event.ledger_settings.${field}`);
  }
  return parsed.data;
}

/** Les réglages, et si un fichier existe déjà pour la société. */
async function stateOf(
  prisma: PrismaService,
  legalEntityId: string,
): Promise<LedgerSettingsState | null> {
  const [row, exported] = await Promise.all([
    prisma.folieEventLedgerSettings.findUnique({ where: { legalEntityId } }),
    prisma.folieEventLedgerExport.count({ where: { legalEntityId } }),
  ]);
  return row === null ? null : stateFromRow(row, exported > 0);
}

function stateFromRow(row: SettingsRow, journalLocked: boolean): LedgerSettingsState {
  return {
    legalEntityId: row.legalEntityId,
    journalCode: row.journalCode,
    personAccount: row.personAccount,
    businessAccount: row.businessAccount,
    salesAccounts: rateAccountsOf(row.salesAccounts, "sales_accounts"),
    vatAccounts: rateAccountsOf(row.vatAccounts, "vat_accounts"),
    journalLocked,
    updatedAt: row.updatedAt,
    updatedByStaffId: row.updatedByStaffId,
  };
}

@Injectable()
export class PrismaLedgerSettingsReader extends LedgerSettingsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  of(legalEntityId: string): Promise<LedgerSettingsState | null> {
    return stateOf(this.prisma, legalEntityId);
  }
}

/**
 * `journal_code` est unique entre sociétés, et figé par un déclencheur dès
 * qu'un fichier existe : l'agrégat le refuse avant, la base de toute façon.
 */
@Injectable()
export class PrismaLedgerSettingsRepository extends LedgerSettingsRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(legalEntityId: string): Promise<LedgerSettings | null> {
    const state = await stateOf(this.prisma, legalEntityId);
    return state === null ? null : LedgerSettings.restore(state);
  }

  async save(settings: LedgerSettings): Promise<void> {
    const state = settings.toState();
    const { legalEntityId } = state;
    const data = {
      journalCode: state.journalCode,
      personAccount: state.personAccount,
      businessAccount: state.businessAccount,
      salesAccounts: state.salesAccounts.map((entry) => ({ ...entry })),
      vatAccounts: state.vatAccounts.map((entry) => ({ ...entry })),
      updatedAt: state.updatedAt,
      updatedByStaffId: state.updatedByStaffId,
    };
    try {
      await this.prisma.folieEventLedgerSettings.upsert({
        where: { legalEntityId },
        create: { legalEntityId, ...data },
        update: data,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new LedgerJournalTakenError(state.journalCode);
      }
      throw error;
    }
  }
}
