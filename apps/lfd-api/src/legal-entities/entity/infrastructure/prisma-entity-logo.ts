import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { EntityLogo } from "../../channels/readings/entity-logo.js";

/**
 * Adaptateur Prisma de la clé du logo.
 *
 * `select` explicite plutôt que la ligne entière, et ce n'est pas une
 * optimisation : ne rien ramener d'autre que la clé rend inexprimable qu'un
 * IBAN créancier se retrouve en mémoire sur le trajet d'un logo.
 */
@Injectable()
export class PrismaEntityLogo extends EntityLogo {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async logoKeyOf(legalEntityId: string): Promise<string | null> {
    const row = await this.prisma.legalEntity.findUnique({
      where: { id: legalEntityId },
      select: { logoKey: true },
    });
    return row?.logoKey ?? null;
  }
}
