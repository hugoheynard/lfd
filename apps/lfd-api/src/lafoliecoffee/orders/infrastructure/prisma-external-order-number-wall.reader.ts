import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { Clock } from "../../../platform/time/clock.js";
import { readCompanyStanding } from "../../shared/company-standing/infrastructure/read-company-standing.js";
import { ExternalOrderNumberWallReader } from "../domain/ports/external-order-number-wall.reader.js";

/**
 * Le mur du client qui corrige la référence d'une commande (§ 3), sur la
 * requête partagée du rôle : la société de la commande, puis le
 * rattachement propre ACCEPTÉ, sinon l'héritage du principal. La personne
 * est celle du `Principal` — jamais un id reçu du corps.
 */
@Injectable()
export class PrismaExternalOrderNumberWallReader extends ExternalOrderNumberWallReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async companyReachedBy(userId: string, orderId: string): Promise<string | null> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { companyId: true },
    });
    const companyId = order?.companyId ?? null;
    if (companyId === null) {
      return null;
    }
    const standing = await readCompanyStanding(this.prisma, this.clock.now(), userId, companyId);
    if (standing === null) {
      return null;
    }
    const reached = (standing.own !== null && standing.ownAccepted) || standing.via !== null;
    return reached ? companyId : null;
  }
}
