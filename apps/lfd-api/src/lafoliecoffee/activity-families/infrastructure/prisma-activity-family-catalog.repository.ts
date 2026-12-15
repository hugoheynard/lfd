import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { Clock } from "../../../platform/time/clock.js";
import { ActivityFamilyCatalog } from "../domain/entities/activity-family-catalog.js";
import { ActivityFamilyCatalogRepository } from "../domain/ports/activity-family-catalog.repository.js";

/**
 * Le catalogue dans `public.activity_families`. Il ne décide de rien : l'ordre
 * de la liste devient `position`, une famille absente est archivée, une
 * archivée qui revient sous la même clé se désarchive.
 */
@Injectable()
export class PrismaActivityFamilyCatalogRepository extends ActivityFamilyCatalogRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async load(): Promise<ActivityFamilyCatalog> {
    const rows = await this.prisma.activityFamily.findMany({
      where: { archivedAt: null },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      select: { id: true, label: true, prefixes: true },
    });
    return ActivityFamilyCatalog.rehydrate(rows);
  }

  async save(catalog: ActivityFamilyCatalog): Promise<void> {
    const now = this.clock.now();
    const families = catalog.families.map((family) => family.toProps());
    await this.prisma.$transaction(async (tx) => {
      for (const [position, family] of families.entries()) {
        const columns = {
          label: family.label,
          prefixes: [...family.prefixes],
          position,
          archivedAt: null,
          updatedAt: now,
        };
        await tx.activityFamily.upsert({
          where: { id: family.id },
          create: { id: family.id, ...columns, createdAt: now },
          update: columns,
        });
      }
      await tx.activityFamily.updateMany({
        where: { archivedAt: null, id: { notIn: families.map((family) => family.id) } },
        data: { archivedAt: now, updatedAt: now },
      });
    });
  }
}
