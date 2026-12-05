import { Injectable } from "@nestjs/common";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { PricedCompanyNamer } from "../domain/ports/priced-company-namer.js";

/** Le nom d'usage d'une société, lu par son identifiant et rien d'autre. */
@Injectable()
export class PrismaPricedCompanyNamer extends PricedCompanyNamer {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async nameOf(companyId: string): Promise<string | null> {
    const company = await this.companies.of(companyId);
    if (company === null) {
      return null;
    }
    // L'enseigne est facultative : sans elle, la raison sociale, comme les
    // écrans (`Company.displayName`) — jamais une chaîne vide.
    const name = company.enseigne === "" ? company.raisonSociale : company.enseigne;
    return name.trim() === "" ? null : name;
  }
}
