import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { CompanyReachability } from "../domain/ports/company-reachability.js";

/**
 * Un numéro sur la fiche (le détenteur) ou sur un interlocuteur, en une
 * requête. Les numéros sont écrits nettoyés (`PhoneNumber`) : vide veut dire
 * absent.
 */
@Injectable()
export class PrismaCompanyReachability extends CompanyReachability {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async isReachable(companyId: string): Promise<boolean> {
    const row = await this.prisma.company.findFirst({
      where: {
        id: companyId,
        OR: [{ contactTelephone: { not: "" } }, { contacts: { some: { telephone: { not: "" } } } }],
      },
      select: { id: true },
    });
    return row !== null;
  }
}
