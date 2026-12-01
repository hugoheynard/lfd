import type { ExternalOrderNumberScopeView } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { effectiveExternalOrderNumber } from "../domain/services/external-order-number-resolution.js";
import { ExternalOrderNumberScopeReader } from "../domain/ports/external-order-number-scope.reader.js";
import { readScopeRows } from "./external-order-number-scope.rows.js";

/**
 * Le réglage pour la carte de la fiche client — la même lecture que le geste,
 * et la même règle que la passation (`effectiveExternalOrderNumber`). Lecture
 * **cross-tenant** assumée, comme le reste de la fiche staff.
 */
@Injectable()
export class PrismaExternalOrderNumberScopeReader extends ExternalOrderNumberScopeReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async read(companyId: string): Promise<ExternalOrderNumberScopeView | null> {
    const rows = await readScopeRows(this.prisma, companyId);
    if (rows === null) {
      return null;
    }
    const { company } = rows;
    const own = company.setting?.enabled ?? null;
    const sitesInherit = company.setting?.sitesInherit ?? false;
    return {
      companyId,
      own,
      effective: effectiveExternalOrderNumber(own, company.parentSitesInherit),
      sitesInherit,
      parentCompanyId: company.parentCompanyId,
      recordedBy:
        company.setting === null
          ? null
          : { name: company.setting.recordedByName, role: company.setting.recordedByRole },
      recordedAt: company.setting?.recordedAt.toISOString() ?? null,
      sites: rows.sites.map((site) => {
        const override = site.setting?.enabled ?? null;
        return {
          siteId: site.id,
          name: site.name,
          inherits: override === null,
          override,
          effective: effectiveExternalOrderNumber(override, sitesInherit),
        };
      }),
    };
  }
}
