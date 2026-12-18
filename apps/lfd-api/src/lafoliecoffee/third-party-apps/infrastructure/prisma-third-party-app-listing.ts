import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { ThirdPartyAppState } from "../domain/entities/third-party-app.js";
import { ThirdPartyAppListing } from "../domain/ports/third-party-app-listing.js";
import { byAppName, thirdPartyAppStateOf } from "./third-party-app-row.js";

/** La liste pour son écran, lue dans `public.third_party_apps`. */
@Injectable()
export class PrismaThirdPartyAppListing extends ThirdPartyAppListing {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listed(includeArchived: boolean): Promise<readonly ThirdPartyAppState[]> {
    const rows = await this.prisma.thirdPartyApp.findMany({
      where: includeArchived ? {} : { archivedAt: null },
    });
    return rows.map(thirdPartyAppStateOf).sort(byAppName);
  }
}
