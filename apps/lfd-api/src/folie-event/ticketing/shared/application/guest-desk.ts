import { Injectable } from "@nestjs/common";
import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { CompanyWalls, type CompanyWall } from "../../../programme/channels/index.js";

/** Ce qu'un geste de l'équipe sur des billets inscrit au journal. Jamais qui tient le billet. */
export interface GuestFact {
  readonly type: JournalFactType;
  readonly subjectType: string;
  readonly subjectId: string;
  /** Le titre de la soirée, tel que les billets le copient. */
  readonly subjectLabel: string;
  readonly legalEntityId: string;
  readonly details: Readonly<Record<string, unknown>>;
}

/**
 * Ce que partagent les gestes de l'équipe sur des billets (`plan-e2.md`,
 * § 8.2) : le périmètre de la personne, relu par la porte du programme — le
 * même mur que ses routes —, et le fait écrit dans la transaction du geste,
 * avec la raison sociale figée comme le programme la fige.
 */
@Injectable()
export class GuestDesk {
  constructor(
    private readonly scopes: CompanyWalls,
    private readonly names: EntityNames,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  scopeOf(staffUserId: string): Promise<CompanyWall> {
    return this.scopes.of(staffUserId);
  }

  /** Le geste et son fait, ensemble ou pas du tout. `null` : rien n'a changé, rien ne s'inscrit. */
  async write(gesture: () => Promise<GuestFact | null>): Promise<void> {
    await this.writeAll(async () => {
      const fact = await gesture();
      return fact === null ? [] : [fact];
    });
  }

  /** Un geste qui touche plusieurs sujets : ses faits, tous avec lui ou aucun. */
  async writeAll(gesture: () => Promise<readonly GuestFact[]>): Promise<void> {
    await this.uow.run(async () => {
      const facts = await gesture();
      if (facts.length === 0) {
        return;
      }
      const names = await this.names.namesOf([
        ...new Set(facts.map(({ legalEntityId }) => legalEntityId)),
      ]);
      for (const { type, subjectType, subjectId, subjectLabel, legalEntityId, details } of facts) {
        await this.journal.append({
          type,
          subjectType,
          subjectId,
          payload: {
            subjectLabel,
            legalEntityId,
            legalEntity: names.get(legalEntityId) ?? null,
            ...details,
          },
        });
      }
    });
  }
}
