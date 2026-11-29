import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import {
  OrderSubstitutionsReader,
  type OrderSubstitution,
  type SubstitutedArticle,
} from "../domain/ports/order-substitutions.reader.js";

/** La sorte d'un lien de remplacement (CHECK `order_supplement_kind_known`). */
const SUBSTITUTION = "substitution";
const FIRST_NOTE_RANK = 1;

/** Un remplacement sans ce qu'il remplace : la base l'interdit, une lecture qui le voit lève. */
class SubstitutionUnreadableError extends TechnicalError {
  constructor(orderId: string) {
    super(
      "orders.substitution.unreadable",
      `Le remplacement porté par le complément ${orderId} ne dit pas ce qu'il remplace : ` +
        "le bon n'est pas imprimé. Signalez-le à l'équipe technique.",
    );
  }
}

const ARTICLE_SELECT = {
  sku: true,
  productNameSnapshot: true,
  quantity: true,
  saleUnit: true,
} as const;

/**
 * L'adaptateur de {@link OrderSubstitutionsReader} : une lecture des liens de
 * remplacement des commandes demandées, avec le numéro des deux commandes,
 * le nom de l'article remplacé sur l'origine, les lignes du complément et
 * son premier bon.
 */
@Injectable()
export class PrismaOrderSubstitutionsReader extends OrderSubstitutionsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async substitutionsOf(orderIds: readonly string[]): Promise<readonly OrderSubstitution[]> {
    if (orderIds.length === 0) {
      return [];
    }
    const ids = [...orderIds];
    const rows = await this.prisma.orderSupplement.findMany({
      where: {
        kind: SUBSTITUTION,
        OR: [{ orderId: { in: ids } }, { originOrderId: { in: ids } }],
      },
      orderBy: { recordedAt: "asc" },
      select: {
        orderId: true,
        originOrderId: true,
        replacedSku: true,
        replacedQuantity: true,
        replacedSaleUnit: true,
        order: {
          select: {
            orderNumber: true,
            lines: { select: ARTICLE_SELECT, orderBy: { id: "asc" } },
            deliveryNotes: { where: { rank: FIRST_NOTE_RANK }, select: { number: true } },
          },
        },
        originOrder: { select: { orderNumber: true, lines: { select: ARTICLE_SELECT } } },
      },
    });
    return rows.map((row) => {
      const { replacedSku, replacedQuantity, replacedSaleUnit } = row;
      if (replacedSku === null || replacedQuantity === null || replacedSaleUnit === null) {
        throw new SubstitutionUnreadableError(row.orderId);
      }
      const named = row.originOrder.lines.find((line) => line.sku === replacedSku);
      return {
        originOrderId: row.originOrderId,
        originOrderNumber: row.originOrder.orderNumber,
        supplementOrderId: row.orderId,
        supplementOrderNumber: row.order.orderNumber,
        supplementNoteNumber: row.order.deliveryNotes[0]?.number ?? null,
        replaced: {
          sku: replacedSku,
          productName: named?.productNameSnapshot ?? replacedSku,
          quantity: replacedQuantity,
          saleUnit: replacedSaleUnit === "weight" ? "weight" : "piece",
        },
        replacements: row.order.lines.map(articleOf),
      };
    });
  }
}

function articleOf(line: {
  readonly sku: string;
  readonly productNameSnapshot: string;
  readonly quantity: number;
  readonly saleUnit: string;
}): SubstitutedArticle {
  return {
    sku: line.sku,
    productName: line.productNameSnapshot,
    quantity: line.quantity,
    saleUnit: line.saleUnit === "weight" ? "weight" : "piece",
  };
}
