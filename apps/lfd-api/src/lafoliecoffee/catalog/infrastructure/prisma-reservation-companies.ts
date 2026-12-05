import { Injectable } from "@nestjs/common";
import { companyDisplayName } from "@lfd/contracts";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { ReservationCompanies } from "../domain/ports/reservation-companies.js";

/** Le nom d'affichage d'une société, lu dans le même bloc (`lafoliecoffee/account` l'écrit). */
@Injectable()
export class PrismaReservationCompanies extends ReservationCompanies {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async nameOf(companyId: string): Promise<string | null> {
    const company = await this.companies.of(companyId);
    return company === null ? null : companyDisplayName(company);
  }
}
