import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { SupplementLink } from "../domain/entities/supplement-link.js";
import { SupplementLinks } from "../domain/ports/supplement-links.js";

/**
 * L'adaptateur de {@link SupplementLinks} : une ligne `order_supplement`,
 * écrite une fois — avec, pour un remplacement, l'article remplacé et la
 * correction du bon d'origine.
 */
@Injectable()
export class PrismaSupplementLinks extends SupplementLinks {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(link: SupplementLink): Promise<void> {
    const { state } = link;
    await this.prisma.orderSupplement.create({
      data: {
        orderId: state.orderId,
        originOrderId: state.originOrderId,
        kind: state.kind,
        proposalId: state.proposalId,
        recordedByStaffId: state.recordedByStaffId,
        recordedAt: state.recordedAt,
        reasonCode: state.reasonCode,
        reason: state.reason,
        ...(state.substitution === undefined
          ? {}
          : {
              replacedSku: state.substitution.replacedSku,
              replacedQuantity: state.substitution.replacedQuantity,
              replacedSaleUnit: state.substitution.replacedSaleUnit,
              correctionId: state.substitution.correctionId,
            }),
      },
    });
  }
}
