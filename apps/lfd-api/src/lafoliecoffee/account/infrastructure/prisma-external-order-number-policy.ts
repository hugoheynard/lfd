import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ExternalOrderNumberPolicy } from "../../orders/domain/ports/external-order-number-policy.js";
import { effectiveExternalOrderNumber } from "../domain/services/external-order-number-resolution.js";

/**
 * Le réglage effectif d'une société qui commande, lu là où le compte le range,
 * en une requête : sa valeur propre, sinon « concerne aussi ses sites » de son
 * principal d'aujourd'hui, sinon non — la règle que l'écran expose.
 */
@Injectable()
export class PrismaExternalOrderNumberPolicy extends ExternalOrderNumberPolicy {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async acceptsFor(companyId: string): Promise<boolean> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: {
        externalOrderNumber: { select: { enabled: true } },
        parentCompany: { select: { externalOrderNumber: { select: { sitesInherit: true } } } },
      },
    });
    if (company === null) {
      return false;
    }
    return effectiveExternalOrderNumber(
      company.externalOrderNumber?.enabled ?? null,
      company.parentCompany?.externalOrderNumber?.sitesInherit ?? null,
    );
  }
}
