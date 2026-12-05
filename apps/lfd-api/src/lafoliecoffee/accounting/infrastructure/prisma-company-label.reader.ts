import { Injectable } from "@nestjs/common";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { CompanyLabelReader } from "../domain/ports/company-label.reader.js";

/** L'enseigne si elle est renseignée, sinon la raison sociale. Lecture seule, même bloc `b2b`. */
@Injectable()
export class PrismaCompanyLabelReader extends CompanyLabelReader {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async labelOf(companyId: string): Promise<string | null> {
    const company = await this.companies.of(companyId);
    if (company === null) {
      return null;
    }
    return company.enseigne.trim() === "" ? company.raisonSociale : company.enseigne;
  }
}
