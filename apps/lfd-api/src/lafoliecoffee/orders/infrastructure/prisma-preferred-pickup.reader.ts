import { Injectable } from "@nestjs/common";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { PreferredPickupReader } from "../domain/ports/preferred-pickup.reader.js";

/**
 * Adaptateur Prisma du point préféré. Le mur est l'identifiant lui-même : on
 * ne lit que la ligne de la société agissante (ou choisie par l'équipe).
 */
@Injectable()
export class PrismaPreferredPickupReader extends PreferredPickupReader {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async preferredPickupOf(companyId: string): Promise<string | null> {
    const company = await this.companies.of(companyId);
    return company?.preferredPickupAddressId ?? null;
  }
}
