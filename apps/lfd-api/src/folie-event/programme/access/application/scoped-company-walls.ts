import { Injectable } from "@nestjs/common";

import { CompanyWalls, type CompanyWall } from "../../channels/company-walls.js";
import { CompanyScopes } from "../domain/ports/company-scopes.js";

/** Le mur publié, lu comme le programme lit le sien : par le périmètre de la personne. */
@Injectable()
export class ScopedCompanyWalls extends CompanyWalls {
  constructor(private readonly scopes: CompanyScopes) {
    super();
  }

  of(staffUserId: string): Promise<CompanyWall> {
    return this.scopes.of(staffUserId);
  }
}
