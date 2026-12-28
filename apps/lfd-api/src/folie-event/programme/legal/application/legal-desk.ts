import type { FolieEventLegalKind } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import type { LegalTextRef } from "../../../../legal-texts/channels/readings/index.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { CompanyNotManagedError } from "../../shared/domain/programme-errors.js";
import { SiteTextsReservedError } from "../domain/legal-errors.js";
import type { LEGAL_FACTS } from "../domain/legal-facts.js";
import { LEGAL_SUBJECT } from "../domain/legal-facts.js";
import { LEGAL_LABELS, salesTermsOf, siteText } from "../domain/legal-holders.js";
import { CompaniesOfSite } from "../domain/ports/companies-of-site.js";

/** Un texte, tel que l'adresse le désigne : les CGV d'une société, ou un texte du site. */
export interface LegalTarget {
  readonly kind: FolieEventLegalKind;
  /** La société pour des CGV ; `null` pour un texte du site. */
  readonly legalEntityId: string | null;
}

/**
 * **Qui peut écrire quoi** : les CGV d'une société qu'on gère ; un texte du site, qui
 * engage toutes les sociétés, seulement qui les gère toutes. Le geste et son fait partent
 * ensemble ; un texte du site s'inscrit au journal de chaque société.
 */
@Injectable()
export class LegalDesk {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly site: CompaniesOfSite,
  ) {}

  /** @param gesture rend les détails du fait ; `null` : rien n'a changé. */
  async write(
    target: LegalTarget,
    staffUserId: string,
    type: (typeof LEGAL_FACTS)[keyof typeof LEGAL_FACTS],
    gesture: (ref: LegalTextRef) => Promise<Readonly<Record<string, unknown>> | null>,
  ): Promise<void> {
    const scope = await this.desk.scopeOf(staffUserId);
    const { ref, companies } = await this.writable(target, scope);
    await this.desk.writeAll(async () => {
      const details = await gesture(ref);
      return details === null
        ? []
        : companies.map((legalEntityId) => ({
            type,
            subjectType: LEGAL_SUBJECT,
            // La société dans le sujet : le journal garde un fait par sujet et par geste.
            subjectId: `${ref.kind}:${legalEntityId}`,
            subjectLabel: LEGAL_LABELS[target.kind],
            legalEntityId,
            details,
          }));
    });
  }

  async managesAll(scope: CompanyScope): Promise<boolean> {
    const companies = await this.site.ids();
    return companies.length > 0 && companies.every((id) => scope.includes(id));
  }

  private async writable({ kind, legalEntityId }: LegalTarget, scope: CompanyScope) {
    if (kind === "sales_terms") {
      if (legalEntityId === null || !scope.includes(legalEntityId)) {
        throw new CompanyNotManagedError();
      }
      return { ref: salesTermsOf(legalEntityId), companies: [legalEntityId] };
    }
    if (!(await this.managesAll(scope))) {
      throw new SiteTextsReservedError();
    }
    return { ref: siteText(kind), companies: await this.site.ids() };
  }
}
