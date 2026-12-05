import { Injectable } from "@nestjs/common";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { PaymentLinkCompanyReader } from "../domain/ports/payment-link-company.reader.js";

@Injectable()
export class PrismaPaymentLinkCompanyReader extends PaymentLinkCompanyReader {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async nameOf(companyId: string): Promise<string | null> {
    const row = await this.companies.of(companyId);
    if (row === null) {
      return null;
    }
    // La règle de `Company.displayName()` : l'enseigne, à défaut la raison sociale.
    return row.enseigne === "" ? row.raisonSociale : row.enseigne;
  }
}
