import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { OrderThirdPartyReference } from "../domain/entities/order-third-party-reference.js";
import {
  OrderThirdPartyReferenceRepository,
  type LockedOrderThirdPartyReference,
} from "../domain/ports/order-third-party-reference.repository.js";

/**
 * L'adaptateur de la référence d'application tierce, sur la ligne de la
 * commande. La base la tient aussi : le déclencheur
 * `orders_settlement_venue_frozen` refuse une référence posée qui change.
 */
@Injectable()
export class PrismaOrderThirdPartyReferenceRepository extends OrderThirdPartyReferenceRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lock(orderId: string): Promise<LockedOrderThirdPartyReference | null> {
    await this.prisma.$queryRaw`
      SELECT "id" FROM "public"."orders" WHERE "id" = ${orderId} FOR UPDATE`;
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        orderNumber: true,
        placedByUserId: true,
        settlementVenue: true,
        thirdPartyOrderReference: true,
      },
    });
    if (row === null) {
      return null;
    }
    return {
      thirdParty: OrderThirdPartyReference.fromSnapshot({
        orderId: row.id,
        reference: row.orderNumber,
        settlementVenue: row.settlementVenue,
        orderReference: row.thirdPartyOrderReference,
      }),
      placedByUserId: row.placedByUserId,
    };
  }

  async save(thirdParty: OrderThirdPartyReference): Promise<void> {
    const state = thirdParty.toSnapshot();
    await this.prisma.order.update({
      where: { id: state.orderId },
      data: { thirdPartyOrderReference: state.orderReference },
    });
  }
}
