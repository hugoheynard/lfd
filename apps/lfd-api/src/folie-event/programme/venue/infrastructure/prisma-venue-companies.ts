import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { VenueCompanies } from "../../channels/venue-companies.js";

@Injectable()
export class PrismaVenueCompanies extends VenueCompanies {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async owns(venueId: string, legalEntityIds: readonly string[]): Promise<boolean> {
    const row = await this.prisma.folieEventVenue.findFirst({
      where: { id: venueId, legalEntityId: { in: [...legalEntityIds] } },
      select: { id: true },
    });
    return row !== null;
  }
}
