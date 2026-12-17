import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { CompanyNotManagedError } from "../../shared/domain/programme-errors.js";
import { Venue } from "../domain/entities/venue.js";
import { VenueRepository } from "../domain/ports/venue.repository.js";
import { toColumns, toSnapshot } from "./venue.mapper.js";

/** `load` verrouille la ligne : deux gestes simultanés se suivent, et le second voit le premier. */
@Injectable()
export class PrismaVenueRepository extends VenueRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string, scope: CompanyScope): Promise<Venue | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_event"."venue" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieEventVenue.findFirst({
      where: { id, legalEntityId: { in: [...scope.legalEntityIds] } },
    });
    return row === null ? null : Venue.rehydrate(toSnapshot(row));
  }

  async save(venue: Venue, scope: CompanyScope): Promise<void> {
    const { id, legalEntityId, ...rest } = venue.toPersistence();
    if (!scope.includes(legalEntityId)) {
      throw new CompanyNotManagedError();
    }
    const columns = toColumns(rest);
    const changed = await this.prisma.folieEventVenue.updateMany({
      where: { id, legalEntityId: { in: [...scope.legalEntityIds] } },
      data: columns,
    });
    if (changed.count === 0) {
      await this.prisma.folieEventVenue.create({ data: { id, legalEntityId, ...columns } });
    }
  }
}
