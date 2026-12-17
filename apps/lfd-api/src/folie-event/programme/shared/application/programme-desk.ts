import { Injectable } from "@nestjs/common";
import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { EntitiesInService } from "../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { CompanyNotManagedError, CompanyOutOfServiceError } from "../domain/programme-errors.js";

/** Ce qu'un geste inscrit au journal. La société en fait toujours partie. */
export interface ProgrammeFact {
  readonly type: JournalFactType;
  readonly subjectType: string;
  readonly subjectId: string;
  readonly subjectLabel: string;
  readonly legalEntityId: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

/**
 * Ce que tous les gestes du programme partagent : le périmètre de la personne,
 * la société où elle crée, et le fait écrit dans la transaction du geste.
 */
@Injectable()
export class ProgrammeDesk {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly names: EntityNames,
    private readonly inService: EntitiesInService,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  scopeOf(staffUserId: string): Promise<CompanyScope> {
    return this.scopes.of(staffUserId);
  }

  /**
   * Le périmètre, une fois prouvé que la personne peut créer dans cette société.
   *
   * @throws {CompanyNotManagedError} hors périmètre, ou inconnue.
   * @throws {CompanyOutOfServiceError} archivée.
   */
  async scopeToCreateIn(legalEntityId: string, staffUserId: string): Promise<CompanyScope> {
    const scope = await this.scopes.of(staffUserId);
    if (!scope.includes(legalEntityId)) {
      throw new CompanyNotManagedError();
    }
    const companies = await this.inService.list();
    if (!companies.some((company) => company.id === legalEntityId)) {
      throw new CompanyOutOfServiceError();
    }
    return scope;
  }

  /** Le geste et son fait, ensemble ou pas du tout. `null` : rien n'a changé, rien ne s'inscrit. */
  async write(gesture: () => Promise<ProgrammeFact | null>): Promise<void> {
    await this.uow.run(async () => {
      const fact = await gesture();
      if (fact === null) {
        return;
      }
      const names = await this.names.namesOf([fact.legalEntityId]);
      await this.journal.append({
        type: fact.type,
        subjectType: fact.subjectType,
        subjectId: fact.subjectId,
        payload: {
          subjectLabel: fact.subjectLabel,
          legalEntityId: fact.legalEntityId,
          legalEntity: names.get(fact.legalEntityId) ?? null,
          ...fact.details,
        },
      });
    });
  }
}
