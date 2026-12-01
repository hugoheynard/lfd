import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ExternalOrderNumberScope } from "../domain/entities/external-order-number-scope.js";
import { ExternalOrderNumberScopeRepository } from "../domain/ports/external-order-number-scope.repository.js";
import { readScopeRows } from "./external-order-number-scope.rows.js";

/**
 * Écrit et relit `company_external_order_number` — une ligne par société
 * réglée. Une dérogation retirée garde sa ligne (`enabled` NULL) et la trace
 * de qui l'a retirée : rien ne se supprime.
 */
@Injectable()
export class PrismaExternalOrderNumberScopeRepository extends ExternalOrderNumberScopeRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(companyId: string): Promise<ExternalOrderNumberScope | null> {
    const rows = await readScopeRows(this.prisma, companyId);
    if (rows === null) {
      return null;
    }
    const { company } = rows;
    return ExternalOrderNumberScope.of({
      company: {
        id: company.id,
        name: company.name,
        enabled: company.setting?.enabled ?? null,
        sitesInherit: company.setting?.sitesInherit ?? false,
        isSite: company.parentCompanyId !== null,
      },
      sites: rows.sites.map((site) => ({
        id: site.id,
        name: site.name,
        override: site.setting?.enabled ?? null,
      })),
    });
  }

  async save(scope: ExternalOrderNumberScope): Promise<void> {
    const recorder = scope.recordedBy;
    const recordedAt = scope.recordedAt;
    if (recorder === null || recordedAt === null) {
      return;
    }
    for (const change of scope.changes) {
      const columns = {
        enabled: change.enabled,
        sitesInherit: change.sitesInherit,
        recordedAt,
        recordedByStaffId: recorder.staffUserId,
        recordedByName: recorder.name,
        recordedByRole: recorder.role,
      };
      await this.prisma.companyExternalOrderNumber.upsert({
        where: { companyId: change.companyId },
        create: { companyId: change.companyId, ...columns },
        update: columns,
      });
    }
  }
}
