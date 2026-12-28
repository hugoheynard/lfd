import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { CompanyNotManagedError } from "../../shared/domain/programme-errors.js";
import { Theme } from "../domain/entities/theme.js";
import { ThemeNameTakenError } from "../domain/errors/theme-errors.js";
import { ThemeRepository } from "../domain/ports/theme.repository.js";
import { toColumns, toSnapshot } from "./theme.mapper.js";

/** `load` verrouille la ligne : deux gestes simultanés se suivent, et le second voit le premier. */
@Injectable()
export class PrismaThemeRepository extends ThemeRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string, scope: CompanyScope): Promise<Theme | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_event"."theme" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieEventTheme.findFirst({
      where: { id, legalEntityId: { in: [...scope.legalEntityIds] } },
    });
    return row === null ? null : Theme.rehydrate(toSnapshot(row));
  }

  async save(theme: Theme, scope: CompanyScope): Promise<void> {
    const { id, legalEntityId, ...rest } = theme.toPersistence();
    if (!scope.includes(legalEntityId)) {
      throw new CompanyNotManagedError();
    }
    const columns = toColumns(rest);
    try {
      const changed = await this.prisma.folieEventTheme.updateMany({
        where: { id, legalEntityId: { in: [...scope.legalEntityIds] } },
        data: columns,
      });
      if (changed.count === 0) {
        await this.prisma.folieEventTheme.create({ data: { id, legalEntityId, ...columns } });
      }
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ThemeNameTakenError(theme.name);
      }
      throw error;
    }
  }
}
