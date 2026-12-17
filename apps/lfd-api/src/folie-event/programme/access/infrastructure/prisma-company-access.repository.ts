import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CompanyAccess } from "../domain/entities/company-access.js";
import { CompanyAccessRepository } from "../domain/ports/company-access.repository.js";

/**
 * Adaptateur du port d'écriture. `load` prend un verrou consultatif
 * transactionnel sur la personne : une ligne à verrouiller peut ne pas encore
 * exister, et deux ouvertures simultanées de la même société écriraient deux
 * fois le fait au journal.
 *
 * `save` ne supprime rien : un accès retiré date sa ligne, un accès rendu
 * ranime la sienne.
 */
@Injectable()
export class PrismaCompanyAccessRepository extends CompanyAccessRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(staffUserId: string): Promise<CompanyAccess> {
    const key = `folie_event.company_access:${staffUserId}`;
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    return CompanyAccess.restore(staffUserId, await this.inForce(staffUserId));
  }

  async save(access: CompanyAccess, at: Date): Promise<void> {
    const { staffUserId } = access;
    const held = new Set(await this.inForce(staffUserId));
    const revoked = [...held].filter((id) => !access.companyIds.has(id));
    if (revoked.length > 0) {
      await this.prisma.folieEventCompanyAccess.updateMany({
        where: { staffUserId, legalEntityId: { in: revoked } },
        data: { revokedAt: at },
      });
    }
    for (const legalEntityId of access.companyIds) {
      if (held.has(legalEntityId)) {
        continue;
      }
      await this.prisma.folieEventCompanyAccess.upsert({
        where: { staffUserId_legalEntityId: { staffUserId, legalEntityId } },
        create: { staffUserId, legalEntityId, grantedAt: at },
        update: { grantedAt: at, revokedAt: null },
      });
    }
  }

  private async inForce(staffUserId: string): Promise<readonly string[]> {
    const rows = await this.prisma.folieEventCompanyAccess.findMany({
      where: { staffUserId, revokedAt: null },
      select: { legalEntityId: true },
    });
    return rows.map((row) => row.legalEntityId);
  }
}
