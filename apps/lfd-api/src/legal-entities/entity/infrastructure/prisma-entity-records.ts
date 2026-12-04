import { Injectable } from "@nestjs/common";

import { FieldCipher } from "../../../platform/crypto/field-cipher.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { EntityRecords, type EntityRecord } from "../../channels/readings/entity-records.js";
import { toEntityRecord } from "./entity-record.mapper.js";
import { toDomain } from "./legal-entity.mapper.js";

/**
 * Adaptateur Prisma de la fiche d'écran.
 *
 * Il **reconstruit l'agrégat** avant de rendre la fiche : un aller-retour de
 * plus par entité, sur une table qui en compte une ou deux, et en échange
 * `canCollect` n'a qu'une définition.
 */
@Injectable()
export class PrismaEntityRecords extends EntityRecords {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
  ) {
    super();
  }

  async list(): Promise<readonly EntityRecord[]> {
    const rows = await this.prisma.legalEntity.findMany({
      // Les vivantes d'abord : une entité archivée est une trace qu'on garde
      // pour les documents qui la citent, pas une fiche qu'on vient consulter.
      orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }],
    });
    // La liste porte déjà l'ensemble : « la dernière en service » se lit sans
    // seconde requête.
    const actives = rows.filter((row) => row.archivedAt === null);
    return rows.map((row) =>
      toEntityRecord(toDomain(row, this.cipher), row.archivedAt === null && actives.length === 1),
    );
  }

  async of(legalEntityId: string): Promise<EntityRecord | null> {
    const row = await this.prisma.legalEntity.findUnique({ where: { id: legalEntityId } });
    if (row === null) {
      return null;
    }
    // Une seule entité ne sait pas combien il en reste : `findFirst` demande
    // l'existence d'une autre en service, pas un total.
    const another = await this.prisma.legalEntity.findFirst({
      where: { id: { not: legalEntityId }, archivedAt: null },
      select: { id: true },
    });
    return toEntityRecord(toDomain(row, this.cipher), row.archivedAt === null && another === null);
  }
}
