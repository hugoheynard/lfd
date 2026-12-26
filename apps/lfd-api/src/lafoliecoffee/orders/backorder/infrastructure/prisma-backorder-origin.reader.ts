import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { preparedLinesOf } from "../../domain/services/prepared-lines.js";
import { PREPARED_GIFT_SELECT, preparedGiftOf } from "../../infrastructure/order-gift.columns.js";
import {
  BackorderOriginReader,
  type BackorderOrigin,
} from "../domain/ports/backorder-origin.reader.js";

/**
 * L'origine du reliquat, par le client routé : dans l'unité de travail de la
 * décision, sous le verrou de la commande qu'elle tient déjà.
 */
@Injectable()
export class PrismaBackorderOriginReader extends BackorderOriginReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofLocked(orderId: string): Promise<BackorderOrigin | null> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        companyId: true,
        placedByUserId: true,
        lines: { select: { sku: true, quantity: true, saleUnit: true } },
        gift: PREPARED_GIFT_SELECT,
      },
    });
    if (row === null) {
      return null;
    }
    return {
      companyId: row.companyId,
      buyerUserId: row.placedByUserId,
      // Le préparé : le reste d'un article compte ses pièces offertes.
      lines: preparedLinesOf(row.lines, preparedGiftOf(row.gift)),
    };
  }
}
