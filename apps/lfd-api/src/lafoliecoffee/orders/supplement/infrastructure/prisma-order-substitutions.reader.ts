import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import {
  OrderSubstitutionsReader,
  type OrderSubstitution,
  type SubstitutedPair,
} from "../domain/ports/order-substitutions.reader.js";
import { preparedLinesOf } from "../../domain/services/prepared-lines.js";
import {
  PREPARED_GIFT_SELECT,
  preparedGiftOf,
  type PreparedGiftRow,
} from "../../infrastructure/order-gift.columns.js";
import { namedArticleOf } from "./substitution-of-supplement.select.js";

/** La sorte d'un lien de remplacement (CHECK `order_supplement_kind_known`). */
const SUBSTITUTION = "substitution";
const FIRST_NOTE_RANK = 1;
/** La sorte de la remise de plafond (`order_discounts.kind`, CHECK). */
const CEILING = "ceiling";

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

/** Une ligne de commande, telle que la lecture la sélectionne. */
interface NamedLine {
  readonly sku: string;
  readonly productNameSnapshot: string;
  readonly quantity: number;
  readonly saleUnit: string;
}

/** Ce que la lecture rend d'un lien : ses colonnes (la première paire) et ses paires rangées. */
interface LinkRow {
  readonly orderId: string;
  readonly replacedSku: string | null;
  readonly replacedQuantity: number | null;
  readonly replacedSaleUnit: string | null;
  readonly replacedPairs: readonly {
    readonly replacedSku: string;
    readonly replacedQuantity: number;
    readonly replacedSaleUnit: string;
    readonly replacementSku: string;
    readonly replacementQuantity: number;
    readonly replacementSaleUnit: string;
  }[];
  readonly order: {
    readonly lines: readonly NamedLine[];
    readonly gift: PreparedGiftRow | null;
  };
  readonly originOrder: {
    readonly lines: readonly NamedLine[];
    readonly gift: PreparedGiftRow | null;
  };
}

/**
 * L'adaptateur de {@link OrderSubstitutionsReader} : une lecture des liens de
 * remplacement des commandes demandées, avec le numéro des deux commandes,
 * leurs paires (`order_supplement_replaced`), le nom de chaque article sur sa
 * commande et le premier bon du complément.
 *
 * Un lien sans paire rangée — écrit avant `order_supplement_replaced` — se
 * relit par ses colonnes `replaced_*` : une paire, dont le remplaçant est la
 * première ligne du complément (un remplacement d'alors n'en avait qu'une).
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
        replacedPairs: {
          orderBy: { rank: "asc" },
          select: {
            replacedSku: true,
            replacedQuantity: true,
            replacedSaleUnit: true,
            replacementSku: true,
            replacementQuantity: true,
            replacementSaleUnit: true,
          },
        },
        order: {
          select: {
            orderNumber: true,
            lines: { select: ARTICLE_SELECT, orderBy: { id: "asc" } },
            // Le remplaçant d'une pièce offerte n'est que là.
            gift: PREPARED_GIFT_SELECT,
            deliveryNotes: { where: { rank: FIRST_NOTE_RANK }, select: { number: true } },
            discounts: {
              where: { kind: CEILING, archivedAt: null },
              select: { amountCents: true },
            },
          },
        },
        // Le cadeau nomme aussi un article remplacé : il peut n'être qu'offert.
        originOrder: {
          select: {
            orderNumber: true,
            lines: { select: ARTICLE_SELECT },
            gift: PREPARED_GIFT_SELECT,
          },
        },
      },
    });
    return rows.map((row) => ({
      originOrderId: row.originOrderId,
      originOrderNumber: row.originOrder.orderNumber,
      supplementOrderId: row.orderId,
      supplementOrderNumber: row.order.orderNumber,
      supplementNoteNumber: row.order.deliveryNotes[0]?.number ?? null,
      pairs: pairsOf(row),
      ceilingCents: ceilingCentsOf(row.order.discounts),
    }));
  }
}

/** La remise de plafond du complément ; `null` sans remise, ou à zéro. */
function ceilingCentsOf(discounts: readonly { readonly amountCents: number }[]): number | null {
  const cents = discounts.reduce((total, discount) => total + discount.amountCents, 0);
  return cents > 0 ? cents : null;
}

/** Les paires rangées, ou la paire que les colonnes du lien portent. */
function pairsOf(row: LinkRow): readonly SubstitutedPair[] {
  const origin = preparedLinesOf(row.originOrder.lines, preparedGiftOf(row.originOrder.gift));
  const replacing = preparedLinesOf(row.order.lines, preparedGiftOf(row.order.gift));
  if (row.replacedPairs.length > 0) {
    return row.replacedPairs.map((pair) => ({
      replaced: namedArticleOf(
        origin,
        pair.replacedSku,
        pair.replacedQuantity,
        pair.replacedSaleUnit,
      ),
      replacement: namedArticleOf(
        replacing,
        pair.replacementSku,
        pair.replacementQuantity,
        pair.replacementSaleUnit,
      ),
    }));
  }
  const { replacedSku, replacedQuantity, replacedSaleUnit } = row;
  const [replacement] = replacing;
  if (
    replacedSku === null ||
    replacedQuantity === null ||
    replacedSaleUnit === null ||
    replacement === undefined
  ) {
    throw new SubstitutionUnreadableError(row.orderId);
  }
  return [
    {
      replaced: namedArticleOf(origin, replacedSku, replacedQuantity, replacedSaleUnit),
      replacement: namedArticleOf(
        replacing,
        replacement.sku,
        replacement.quantity,
        replacement.saleUnit,
      ),
    },
  ];
}
