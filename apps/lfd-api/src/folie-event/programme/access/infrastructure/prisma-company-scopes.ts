import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../domain/company-scope.js";
import { CompanyAccess } from "../domain/entities/company-access.js";
import { CompanyScopes } from "../domain/ports/company-scopes.js";

/** Le périmètre, lu par le préfixe de la clé primaire. Un accès retiré ne compte pas. */
@Injectable()
export class PrismaCompanyScopes extends CompanyScopes {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(staffUserId: string): Promise<CompanyScope> {
    const rows = await this.prisma.folieEventCompanyAccess.findMany({
      where: { staffUserId, revokedAt: null },
      select: { legalEntityId: true },
    });
    return CompanyAccess.restore(
      staffUserId,
      rows.map((row) => row.legalEntityId),
    ).scope();
  }
}
