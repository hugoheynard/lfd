import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { isUniqueViolation } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { AccountingActivity } from "../domain/entities/accounting-activity.js";
import {
  AccountingActivitiesReader,
  AccountingActivityRepository,
} from "../domain/ports/accounting-activity.repository.js";
import {
  AccountingActivityNameTakenError,
  ActivityAccountAlreadyDatedError,
} from "../domain/errors/manual-invoicing-reference-errors.js";
import { VatRatePercent } from "../domain/value-objects/vat-rate-percent.js";

const ACTIVITY_INCLUDE = {
  accounts: { orderBy: [{ effectiveFrom: "asc" }, { vatRatePercent: "asc" }] },
} as const satisfies Prisma.AccountingActivityInclude;

type ActivityRow = Prisma.AccountingActivityGetPayload<{ include: typeof ACTIVITY_INCLUDE }>;

/** Un jour local écrit à minuit UTC : la colonne est un DATE, sans fuseau. */
function dayColumn(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

function toActivity(row: ActivityRow): AccountingActivity {
  return AccountingActivity.restore({
    id: row.id,
    name: row.name,
    accounts: row.accounts.map((account) => ({
      ratePercent: account.vatRatePercent.toNumber(),
      effectiveFrom: account.effectiveFrom.toISOString().slice(0, 10),
      account: account.account,
    })),
  });
}

@Injectable()
export class PrismaAccountingActivityRepository extends AccountingActivityRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<AccountingActivity | null> {
    const row = await this.prisma.accountingActivity.findUnique({
      where: { id },
      include: ACTIVITY_INCLUDE,
    });
    return row === null ? null : toActivity(row);
  }

  /**
   * Une course entre deux écrans se tranche en base : le nom unique, la clé
   * (activité, taux, date d'effet) — traduites dans les refus du domaine.
   */
  async save(activity: AccountingActivity, by: { readonly staffId: string }): Promise<void> {
    if (activity.isNew) {
      await this.refusingDuplicate(
        () =>
          this.prisma.accountingActivity.create({
            data: { id: activity.id, name: activity.name },
          }),
        () => new AccountingActivityNameTakenError(activity.name),
      );
    }
    const [first] = activity.added;
    if (first === undefined) {
      return;
    }
    await this.refusingDuplicate(
      () =>
        this.prisma.accountingActivityAccount.createMany({
          data: activity.added.map((version) => ({
            activityId: activity.id,
            vatRatePercent: VatRatePercent.of(version.ratePercent).toColumn(),
            effectiveFrom: dayColumn(version.effectiveFrom),
            account: version.account,
            recordedByStaffId: by.staffId,
          })),
        }),
      () =>
        new ActivityAccountAlreadyDatedError(
          activity.name,
          first.ratePercent,
          first.effectiveFrom,
          first.account,
        ),
    );
  }

  private async refusingDuplicate(
    write: () => Promise<unknown>,
    refusal: () => Error,
  ): Promise<void> {
    try {
      await write();
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw refusal();
      }
      throw error;
    }
  }
}

@Injectable()
export class PrismaAccountingActivitiesReader extends AccountingActivitiesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<readonly AccountingActivity[]> {
    const rows = await this.prisma.accountingActivity.findMany({
      include: ACTIVITY_INCLUDE,
      orderBy: { name: "asc" },
    });
    return rows.map(toActivity);
  }

  async byIds(ids: readonly string[]): Promise<readonly AccountingActivity[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.prisma.accountingActivity.findMany({
      where: { id: { in: [...ids] } },
      include: ACTIVITY_INCLUDE,
      orderBy: { name: "asc" },
    });
    return rows.map(toActivity);
  }
}
