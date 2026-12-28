import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SpaceChoice, type SpaceHolder } from "../domain/entities/space-choice.js";
import { SpaceChoiceRepository } from "../domain/ports/space-choice.repository.js";

/**
 * Un premier choix n'a pas de ligne à verrouiller : le verrou est consultatif, sur
 * l'événement, et deux gestes simultanés se suivent.
 */
@Injectable()
export class PrismaSpaceChoiceRepository extends SpaceChoiceRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(holder: SpaceHolder, legalEntityId: string): Promise<SpaceChoice> {
    const key = `folie_event.space_choice:${holder.type}:${holder.id}`;
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    const row = await this.prisma.folieEventSpaceChoice.findFirst({
      where: { holderType: holder.type, holderId: holder.id, legalEntityId },
    });
    return row === null
      ? SpaceChoice.none(holder, legalEntityId)
      : SpaceChoice.rehydrate({
          holder,
          legalEntityId,
          spaceIds: row.chosen ? row.spaceIds : null,
          version: row.version,
        });
  }

  async save(choice: SpaceChoice): Promise<void> {
    const { holder, legalEntityId, spaceIds, version } = choice.toPersistence();
    const columns = { chosen: spaceIds !== null, spaceIds: [...(spaceIds ?? [])], version };
    const key = { holderType: holder.type, holderId: holder.id };
    await this.prisma.folieEventSpaceChoice.upsert({
      where: { holderType_holderId: key },
      update: columns,
      create: { ...key, legalEntityId, ...columns },
    });
  }
}
