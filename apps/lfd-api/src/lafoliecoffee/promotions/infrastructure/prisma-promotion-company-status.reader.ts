import { Injectable } from "@nestjs/common";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import {
  CLOSING_STATUS,
  isClosedWith,
} from "../../shared/company-standing/domain/company-closure.js";
import type { StandingCompanyStatus } from "../../shared/company-standing/domain/company-standing.js";
import { PromotionCompanyStatusReader } from "../domain/ports/promotion-company-status.reader.js";

/**
 * Le statut d'une société, relu à chaque question — jamais d'un jeton ; la
 * société en mémoire est juste par estampille. Une société FERMÉE
 * (`isCompanyClosed` : supprimée ou résiliée) répond le statut qui ferme : les publics la jugent alors comme `companyServiceOf`
 * juge une société close, et un compte supprimé resté `active` n'est pas un
 * « pro actif ».
 */
@Injectable()
export class PrismaPromotionCompanyStatusReader extends PromotionCompanyStatusReader {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async companyStatusOf(companyId: string): Promise<StandingCompanyStatus | null> {
    const company = await this.companies.of(companyId);
    if (company === null) {
      return null;
    }
    // Supprimée ou résiliée : la règle unique de `company-closure.ts`.
    return isClosedWith(company.status, company.archived) ? CLOSING_STATUS : company.status;
  }
}
