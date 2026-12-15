import { Module } from "@nestjs/common";

import { ReplaceActivityFamiliesHandler } from "./application/commands/replace-activity-families.handler.js";
import { GetActivityFamiliesHandler } from "./application/queries/get-activity-families.handler.js";
import { ActivityFamiliesReading } from "./domain/ports/activity-families.reading.js";
import { ActivityFamilyCatalogRepository } from "./domain/ports/activity-family-catalog.repository.js";
import { AdminActivityFamiliesController } from "./http/admin-activity-families.controller.js";
import { CatalogActivityFamiliesReading } from "./infrastructure/catalog-activity-families.reading.js";
import { PrismaActivityFamilyCatalogRepository } from "./infrastructure/prisma-activity-family-catalog.repository.js";

/**
 * **Les familles d'activité** — le réglage commun qui regroupe les codes NAF
 * en familles, lu par les audiences et le chiffre d'affaires
 * (`documentation/commandes/les-familles-d-activite.md`). Possède
 * `public.activity_families` et n'exporte que sa lecture publiée.
 */
@Module({
  controllers: [AdminActivityFamiliesController],
  providers: [
    GetActivityFamiliesHandler,
    ReplaceActivityFamiliesHandler,
    { provide: ActivityFamilyCatalogRepository, useClass: PrismaActivityFamilyCatalogRepository },
    { provide: ActivityFamiliesReading, useClass: CatalogActivityFamiliesReading },
  ],
  exports: [ActivityFamiliesReading],
})
export class ActivityFamiliesModule {}
