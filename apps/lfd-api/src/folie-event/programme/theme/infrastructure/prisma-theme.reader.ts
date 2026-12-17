import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import type { ThemeSnapshot } from "../domain/entities/theme.js";
import { ThemeReader, type ThemeFilters } from "../domain/ports/theme.reader.js";
import { toSnapshot } from "./theme.mapper.js";

@Injectable()
export class PrismaThemeReader extends ThemeReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(filters: ThemeFilters, scope: CompanyScope): Promise<readonly ThemeSnapshot[]> {
    const { legalEntityId } = filters;
    const companies = scope.legalEntityIds.filter(
      (id) => legalEntityId === undefined || id === legalEntityId,
    );
    const rows = await this.prisma.folieEventTheme.findMany({
      where: { legalEntityId: { in: companies }, status: filters.status },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return rows.map(toSnapshot);
  }

  async among(ids: readonly string[], scope: CompanyScope): Promise<readonly ThemeSnapshot[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.prisma.folieEventTheme.findMany({
      where: { id: { in: [...ids] }, legalEntityId: { in: [...scope.legalEntityIds] } },
    });
    return rows.map(toSnapshot);
  }

  async one(id: string, scope: CompanyScope): Promise<ThemeSnapshot | null> {
    const row = await this.prisma.folieEventTheme.findFirst({
      where: { id, legalEntityId: { in: [...scope.legalEntityIds] } },
    });
    return row === null ? null : toSnapshot(row);
  }
}
