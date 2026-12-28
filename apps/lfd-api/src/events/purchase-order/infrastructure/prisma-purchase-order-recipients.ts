import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PurchaseOrderRecipients } from "../domain/ports/purchase-order-recipients.js";

/**
 * Efface les personnes des bons, en une écriture ciblée plutôt que par l'agrégat :
 * aucune règle ne peut la refuser, et elle doit atteindre toutes les versions à la
 * fois. Celles déjà effacées gardent leur instant, le déclencheur refuserait d'en
 * changer.
 */
@Injectable()
export class PrismaPurchaseOrderRecipients extends PurchaseOrderRecipients {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async eraseForEvent(eventId: string, at: Date): Promise<void> {
    await this.prisma.eventPurchaseOrder.updateMany({
      where: {
        order: { eventId },
        recipientErasedAt: null,
        // Un retrait ne porte personne : il n'a rien à effacer.
        OR: [
          { recipientName: { not: null } },
          { recipientPhone: { not: null } },
          { deliveryAddress: { not: Prisma.DbNull } },
        ],
      },
      data: {
        recipientName: null,
        recipientPhone: null,
        deliveryAddress: Prisma.DbNull,
        recipientErasedAt: at,
      },
    });
  }
}
