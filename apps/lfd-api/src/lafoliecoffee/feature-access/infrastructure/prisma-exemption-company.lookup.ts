import { Injectable } from "@nestjs/common";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { companyDisplayName } from "../../account/domain/services/company-display-name.js";
import type { ExemptionCompanyFacts } from "../domain/feature-company-exemption.js";
import { ExemptionCompanyLookup } from "../domain/ports/exemption-company.lookup.js";

/**
 * La société qu'un ajout désigne, lue en `companies` (même bloc, lecture
 * seule, par la clé primaire) : son nom d'usage et son archivage.
 */
@Injectable()
export class PrismaExemptionCompanyLookup extends ExemptionCompanyLookup {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async describe(companyId: string): Promise<ExemptionCompanyFacts | null> {
    const row = await this.companies.of(companyId);
    return row === null
      ? null
      : { id: row.id, name: companyDisplayName(row), archived: row.archived };
  }
}
