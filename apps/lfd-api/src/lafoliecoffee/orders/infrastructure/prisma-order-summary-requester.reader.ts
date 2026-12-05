import { companyDisplayName } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { OrderSummaryRequesterReader } from "../domain/ports/order-summary-requester.reader.js";

/** Le nom de la société demandeuse, comme le récapitulatif nomme ses tables. */
@Injectable()
export class PrismaOrderSummaryRequesterReader extends OrderSummaryRequesterReader {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async nameOf(companyId: string): Promise<string | null> {
    const company = await this.companies.of(companyId);
    return company === null ? null : companyDisplayName(company);
  }
}
