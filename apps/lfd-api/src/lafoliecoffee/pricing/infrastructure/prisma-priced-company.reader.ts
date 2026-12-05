import { Injectable } from "@nestjs/common";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { PricedCompanyReader } from "../domain/ports/priced-company.reader.js";

/** L'existence d'une société, lue par son identifiant et rien d'autre. */
@Injectable()
export class PrismaPricedCompanyReader extends PricedCompanyReader {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async exists(companyId: string): Promise<boolean> {
    // On ne veut pas la société, on veut savoir si elle est là : le port ne
    // rend qu'un booléen, l'appelant ne lit aucune de ses colonnes.
    const company = await this.companies.of(companyId);
    return company !== null;
  }
}
