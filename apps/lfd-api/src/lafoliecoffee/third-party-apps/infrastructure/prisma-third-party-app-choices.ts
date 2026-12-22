import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  ThirdPartyAppChoices,
  type ProposedThirdPartyApp,
} from "../domain/ports/third-party-app-choices.js";

/**
 * Ce que la liste répond à la saisie, lu dans `public.third_party_apps`. Le
 * nom se compare comme l'index unique le compare (`lower(btrim(name))`), et
 * la requête le sert.
 */
@Injectable()
export class PrismaThirdPartyAppChoices extends ThirdPartyAppChoices {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  proposed(id: string): Promise<ProposedThirdPartyApp | null> {
    return this.prisma.thirdPartyApp.findFirst({
      where: { id, archivedAt: null },
      select: { id: true, name: true },
    });
  }

  async proposedNamed(name: string): Promise<ProposedThirdPartyApp | null> {
    const [row] = await this.prisma.$queryRaw<ProposedThirdPartyApp[]>`
      SELECT "id", "name"
        FROM "public"."third_party_apps"
       WHERE "archived_at" IS NULL
         AND lower(btrim("name")) = lower(btrim(${name}))
       LIMIT 1`;
    return row ?? null;
  }
}
