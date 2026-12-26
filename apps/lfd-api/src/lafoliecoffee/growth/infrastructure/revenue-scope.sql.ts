import type { BasketClientele } from "@lfd/backoffice-contracts";

import { Prisma } from "../../../platform/database/client/client.js";
import type { DaySpan } from "../domain/revenue/revenue-periods.js";
import { REVENUE_ORDER_STATUSES, REVENUE_PAYMENT_STATUSES } from "../domain/revenue-scope.js";
import { LOCAL_PLACED_AT } from "./made-to-order-lines.sql.js";

/**
 * **Le `WHERE` du chiffre d'affaires en SQL**, sur `"orders" "o"` : la règle de
 * `revenueWhere` (statut, règlement, rien de réglé en boutique, rien d'offert)
 * sur les jours de passation à Paris. La borne brute sur `created_at`, élargie
 * d'un jour de chaque côté, garde l'index.
 *
 * Écrit une fois pour le chiffre d'affaires et les ventes par produit : deux
 * pages qui ne compteraient pas les mêmes commandes se contrediraient.
 */
export function revenueScope(span: DaySpan): Prisma.Sql {
  return Prisma.sql`
    WHERE "o"."created_at" >= ${span.from}::date - 1
      AND "o"."created_at" < ${span.to}::date + 2
      AND ${LOCAL_PLACED_AT}::date BETWEEN ${span.from}::date AND ${span.to}::date
      AND "o"."status"::text IN (${Prisma.join([...REVENUE_ORDER_STATUSES])})
      AND "o"."payment_status"::text IN (${Prisma.join([...REVENUE_PAYMENT_STATUSES])})
      AND "o"."settlement_venue" IS NULL
      AND "o"."offer_nature" IS NULL`;
}

/**
 * **Une ligne vendue**, sur `"order_lines" "l"` : un cadeau rangé parmi les lignes d'une
 * commande d'avant n'est pas une vente (`plan-une-seule-bouteille.md`). Le cadeau rangé
 * à part n'est pas dans la table : rien à écarter.
 */
export const SOLD_LINE = Prisma.sql`"l"."gift_offer_id" IS NULL`;

/** Une clientèle seule, à la suite de `revenueScope` ; `null` : toutes. */
export function clienteleScope(clientele: BasketClientele | null): Prisma.Sql {
  return clientele === null ? Prisma.empty : Prisma.sql`AND "o"."clientele"::text = ${clientele}`;
}

/** Le client d'une commande : la société, sinon la personne. */
export const CLIENT_KEY = Prisma.sql`CASE WHEN "o"."company_id" IS NULL
  THEN 'person:' || "o"."placed_by_user_id"
  ELSE 'company:' || "o"."company_id" END`;

/** Marchandises HT : la définition de `goodsCents` (`revenue-scope.ts`), en SQL. */
export const GOODS_HT = Prisma.sql`SUM(GREATEST(0,
  "o"."subtotal_cents" - "o"."discount_cents" - "o"."voucher_discount_cents"))::int`;

/** TTC − TVA : la définition de `revenueHtCentsOf` (`reporting/domain/services/sales-summary.ts`). */
export const REVENUE_HT = Prisma.sql`SUM("o"."total_cents" - "o"."vat_cents")::int`;
