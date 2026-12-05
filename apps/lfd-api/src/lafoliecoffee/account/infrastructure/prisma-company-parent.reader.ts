import { Injectable } from "@nestjs/common";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { CompanyParentReader, type CompanyParent } from "../domain/ports/company-parent.reader.js";

@Injectable()
export class PrismaCompanyParentReader extends CompanyParentReader {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async parentOf(companyId: string): Promise<CompanyParent | null> {
    const company = await this.companies.of(companyId);
    return company === null ? null : { parentCompanyId: company.parentCompanyId };
  }
}
