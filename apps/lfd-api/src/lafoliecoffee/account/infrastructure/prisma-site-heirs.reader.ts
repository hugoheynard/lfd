import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { readSiteHeirs } from "../../shared/company-standing/infrastructure/read-site-heirs.js";
import { SiteHeirsReader, type SiteHeirRecord } from "../domain/ports/site-heirs.reader.js";

/** Les héritiers d'un site, par la règle partagée de `company-standing/`. */
@Injectable()
export class PrismaSiteHeirsReader extends SiteHeirsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  heirsOf(companyId: string): Promise<readonly SiteHeirRecord[]> {
    return readSiteHeirs(this.prisma, companyId);
  }
}
