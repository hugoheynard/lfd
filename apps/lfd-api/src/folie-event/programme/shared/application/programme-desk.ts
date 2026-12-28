import { Injectable } from "@nestjs/common";
import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { EntitiesInService } from "../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { UnitOfWork, type UnitOfWorkOptions } from "../../../../platform/database/unit-of-work.js";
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
    await this.assertInService(legalEntityId);
    return scope;
  }

  /** @throws {CompanyOutOfServiceError} archivée : on n'y crée plus rien. */
  async assertInService(legalEntityId: string): Promise<void> {
    if (!(await this.companiesInService()).has(legalEntityId)) {
      throw new CompanyOutOfServiceError();
    }
  }

  async companiesInService(): Promise<ReadonlySet<string>> {
    return new Set((await this.inService.list()).map((company) => company.id));
  }

  /** Le geste et son fait, ensemble ou pas du tout. `null` : rien n'a changé, rien ne s'inscrit. */
  async write(
    gesture: () => Promise<ProgrammeFact | null>,
    options?: UnitOfWorkOptions,
  ): Promise<void> {
    await this.writeAll(async () => {
      const fact = await gesture();
      return fact === null ? [] : [fact];
    }, options);
  }

  /** Un geste sur plusieurs fiches : un fait par fiche, tout ou rien. */
  async writeAll(
    gesture: () => Promise<readonly ProgrammeFact[]>,
    options?: UnitOfWorkOptions,
  ): Promise<void> {
    await this.uow.run(async () => {
      const facts = await gesture();
      if (facts.length === 0) {
        return;
      }
      const names = await this.names.namesOf([...new Set(facts.map((f) => f.legalEntityId))]);
      await this.journal.appendAll(
        facts.map(({ type, subjectType, subjectId, subjectLabel, legalEntityId, details }) => ({
          type,
          subjectType,
          subjectId,
          payload: {
            subjectLabel,
            legalEntityId,
            legalEntity: names.get(legalEntityId) ?? null,
            ...details,
          },
        })),
      );
    }, options);
  }
}
