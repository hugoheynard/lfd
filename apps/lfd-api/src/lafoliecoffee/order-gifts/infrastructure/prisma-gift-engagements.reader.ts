import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  GiftEngagementsReader,
  type GiftOfferStanding,
} from "../domain/ports/gift-engagements.reader.js";

interface StandingRow extends GiftOfferStanding {
  readonly offerId: string;
}

/**
 * Le compte, une instruction pour toutes les offres demandées. Un cadeau se range à
 * part ou parmi les lignes, jamais aux deux endroits : les deux s'additionnent.
 *
 * 🔴 `status <> 'cancelled'` est ce qui rend la place d'une commande annulée :
 * aucun des chemins qui écrivent `cancelled` ne connaît les cadeaux (C4).
 *
 * Une commande née d'un reliquat porte la ligne de son origine sans prendre une
 * seconde place (C9) : ses pièces sont déjà comptées sur elle. Un complément qui remplace
 * des pièces offertes non plus, pour la même raison.
 *
 * « Payée » : encaissée, remboursée sans être annulée, ou sans rien à payer.
 */
@Injectable()
export class PrismaGiftEngagementsReader extends GiftEngagementsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async standingsOf(offerIds: readonly string[]): Promise<ReadonlyMap<string, GiftOfferStanding>> {
    if (offerIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<StandingRow[]>`
      WITH "given" AS (
        SELECT "gift_offer_id" AS "offer_id", "order_id", "quantity"
        FROM "public"."order_lines"
        WHERE "gift_offer_id" IN (${Prisma.join([...offerIds])})
        UNION ALL
        SELECT "offer_id", "order_id", "quantity"
        FROM "public"."order_gifts"
        WHERE "offer_id" IN (${Prisma.join([...offerIds])})
      )
      SELECT g."offer_id" AS "offerId",
        COUNT(DISTINCT o."id")::int AS "orders",
        COALESCE(SUM(g."quantity"), 0)::int AS "gifts",
        (COUNT(DISTINCT o."id") FILTER (
          WHERE o."payment_status" NOT IN ('pending', 'failed')))::int AS "paidOrders"
      FROM "given" g
      JOIN "public"."orders" o ON o."id" = g."order_id"
      WHERE o."status" <> 'cancelled'
        AND NOT EXISTS (
          SELECT 1 FROM "public"."backorder" b WHERE b."converted_order_id" = o."id")
        AND NOT EXISTS (
          SELECT 1 FROM "public"."order_supplement" s WHERE s."order_id" = o."id")
      GROUP BY g."offer_id"`;
    return new Map(rows.map(({ offerId, ...standing }) => [offerId, standing]));
  }
}
