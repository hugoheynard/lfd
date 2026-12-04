import { Injectable } from "@nestjs/common";

import { CompanyMercurialeReader } from "../../pricing/domain/ports/company-mercuriale.reader.js";
import { LiveMercurialeCompanies } from "../domain/ports/live-mercuriale-companies.js";

/** Passe par la lecture que le contexte des prix publie, sans toucher ses tables. */
@Injectable()
export class PricingLiveMercurialeCompanies extends LiveMercurialeCompanies {
  constructor(private readonly mercuriales: CompanyMercurialeReader) {
    super();
  }

  async at(at: Date): Promise<ReadonlySet<string>> {
    const live = await this.mercuriales.liveEverywhere(at);
    return new Set(live.map((mercuriale) => mercuriale.companyId));
  }
}
