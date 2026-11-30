import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { firstPairOf, type SupplementLink } from "../domain/entities/supplement-link.js";
import { SupplementLinks } from "../domain/ports/supplement-links.js";

/**
 * L'adaptateur de {@link SupplementLinks} : une ligne `order_supplement`,
 * écrite une fois — avec, pour un remplacement, la correction du bon
 * d'origine et ses paires (`order_supplement_replaced`, une par rang, dès 1),
 * dans l'unité de l'appelant.
 *
 * Les colonnes `replaced_*` du lien portent la PREMIÈRE paire, et la
 * porteront toujours : le CHECK `order_supplement_substitution_shape` exige
 * un remplacé sur tout lien de remplacement, et un lien écrit avant les
 * paires se relit par elles.
 */
@Injectable()
export class PrismaSupplementLinks extends SupplementLinks {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(link: SupplementLink): Promise<void> {
    const { state } = link;
    const substitution = state.substitution;
    const first = substitution === undefined ? undefined : firstPairOf(substitution);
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
        ...(substitution === undefined || first === undefined
          ? {}
          : {
              replacedSku: first.replaced.sku,
              replacedQuantity: first.replaced.quantity,
              replacedSaleUnit: first.replaced.saleUnit,
              correctionId: substitution.correctionId,
            }),
      },
    });
    if (substitution === undefined) {
      return;
    }
    await this.prisma.orderSupplementReplaced.createMany({
      data: substitution.pairs.map(({ replaced, replacement }, index) => ({
        orderId: state.orderId,
        rank: index + 1,
        replacedSku: replaced.sku,
        replacedQuantity: replaced.quantity,
        replacedSaleUnit: replaced.saleUnit,
        replacementSku: replacement.sku,
        replacementQuantity: replacement.quantity,
        replacementSaleUnit: replacement.saleUnit,
      })),
    });
  }
}
