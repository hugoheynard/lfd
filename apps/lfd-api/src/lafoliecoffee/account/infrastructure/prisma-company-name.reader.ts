import { Injectable } from "@nestjs/common";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { CompanyNameReader } from "../domain/ports/company-name.reader.js";

/** La même règle que `Company.displayName` : l'enseigne, sinon la raison sociale. */
@Injectable()
export class PrismaCompanyNameReader extends CompanyNameReader {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async nameOf(companyId: string): Promise<string | null> {
    const row = await this.companies.of(companyId);
    if (row === null) {
      return null;
    }
    return row.enseigne === "" ? row.raisonSociale : row.enseigne;
  }
}
