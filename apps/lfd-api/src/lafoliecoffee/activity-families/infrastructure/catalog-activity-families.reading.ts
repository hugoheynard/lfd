import { Injectable } from "@nestjs/common";

import type { ActivityFamilyCatalog } from "../domain/entities/activity-family-catalog.js";
import { ActivityFamiliesReading } from "../domain/ports/activity-families.reading.js";
import { ActivityFamilyCatalogRepository } from "../domain/ports/activity-family-catalog.repository.js";

/** La lecture publiée : la même requête que le chargement de l'agrégat, les actives par rang. */
@Injectable()
export class CatalogActivityFamiliesReading extends ActivityFamiliesReading {
  constructor(private readonly repository: ActivityFamilyCatalogRepository) {
    super();
  }

  catalog(): Promise<ActivityFamilyCatalog> {
    return this.repository.load();
  }
}
