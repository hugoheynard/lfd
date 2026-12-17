import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import type { VenueSnapshot } from "../domain/entities/venue.js";
import { VenueReader, type VenueFilters } from "../domain/ports/venue.reader.js";
import { toSnapshot } from "./venue.mapper.js";

@Injectable()
export class PrismaVenueReader extends VenueReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(filters: VenueFilters, scope: CompanyScope): Promise<readonly VenueSnapshot[]> {
    const { legalEntityId } = filters;
    const companies = scope.legalEntityIds.filter(
      (id) => legalEntityId === undefined || id === legalEntityId,
    );
    const rows = await this.prisma.folieEventVenue.findMany({
      where: { legalEntityId: { in: companies }, status: filters.status },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return rows.map(toSnapshot);
  }

  async one(id: string, scope: CompanyScope): Promise<VenueSnapshot | null> {
    const row = await this.prisma.folieEventVenue.findFirst({
      where: { id, legalEntityId: { in: [...scope.legalEntityIds] } },
    });
    return row === null ? null : toSnapshot(row);
  }
}
