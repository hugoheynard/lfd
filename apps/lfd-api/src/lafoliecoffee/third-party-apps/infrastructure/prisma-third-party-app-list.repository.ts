import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../platform/database/json-columns.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ThirdPartyAppList } from "../domain/entities/third-party-app-list.js";
import { ThirdPartyAppNameTakenError } from "../domain/errors/third-party-app-errors.js";
import { ThirdPartyAppListRepository } from "../domain/ports/third-party-app-list.repository.js";
import { thirdPartyAppStateOf } from "./third-party-app-row.js";

/**
 * La liste dans `public.third_party_apps`. Elle ne décide de rien : elle
 * écrit les applications que le geste a touchées, sans jamais effacer. Un
 * nom pris par un geste simultané saute sur l'index unique
 * `third_party_apps_name_normalized_key` — le seul unique de la table hors
 * clé primaire, qu'un identifiant neuf ne heurte pas.
 */
@Injectable()
export class PrismaThirdPartyAppListRepository extends ThirdPartyAppListRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(): Promise<ThirdPartyAppList> {
    const rows = await this.prisma.thirdPartyApp.findMany();
    return ThirdPartyAppList.rehydrate(rows.map(thirdPartyAppStateOf));
  }

  async save(list: ThirdPartyAppList): Promise<void> {
    for (const app of list.touched()) {
      const { id, name, archivedAt, createdAt, createdByStaffId } = app.toState();
      try {
        await this.prisma.thirdPartyApp.upsert({
          where: { id },
          create: { id, name, archivedAt, createdAt, createdByStaffId },
          update: { name, archivedAt },
        });
      } catch (error: unknown) {
        if (isUniqueViolation(error)) {
          throw new ThirdPartyAppNameTakenError(name, false);
        }
        throw error;
      }
    }
  }
}
