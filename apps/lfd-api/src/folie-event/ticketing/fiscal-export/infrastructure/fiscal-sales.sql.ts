import { Prisma } from "../../../../platform/database/client/client.js";

/**
 * Les ventes d'origine d'une société sur une période (`plan-e5.md`, § 6.5).
 * Un billet d'origine n'a pas de `reissued_from` ; ses réémis se suivent par
 * `reissued_from` jusqu'au dernier (une séance peut être reportée deux fois),
 * qui donne la séance finale, le lieu et l'état. La période se juge sur
 * l'émission d'origine : un report ne déplace pas une vente. Le remboursement
 * se somme sur toute la chaîne — en pratique sur le dernier billet, un billet
 * reporté ne se rendant pas. La société est dans chaque `where`.
 */
export function fiscalSalesOf(legalEntityId: string, startsAt: Date, endsBefore: Date): Prisma.Sql {
  return Prisma.sql`
    WITH RECURSIVE "chain" AS (
      SELECT o."id" AS "origin_id", o."id" AS "ticket_id", 0 AS "depth"
        FROM "folie_event"."ticket" o
       WHERE o."legal_entity_id" = ${legalEntityId}
         AND o."reissued_from" IS NULL
         AND o."issued_at" >= ${startsAt} AND o."issued_at" < ${endsBefore}
      UNION ALL
      SELECT c."origin_id", t."id", c."depth" + 1
        FROM "chain" c
        JOIN "folie_event"."ticket" t
          ON t."reissued_from" = c."ticket_id" AND t."legal_entity_id" = ${legalEntityId}
    ), "last" AS (
      SELECT DISTINCT ON (c."origin_id") c."origin_id", c."ticket_id"
        FROM "chain" c
       ORDER BY c."origin_id", c."depth" DESC
    ), "refunds" AS (
      SELECT c."origin_id", sum(l."amount_cents") AS "cents"
        FROM "chain" c
        JOIN "folie_event"."refund_decision_line" l ON l."ticket_id" = c."ticket_id"
        JOIN "folie_event"."refund_decision" d
          ON d."id" = l."decision_id" AND d."legal_entity_id" = ${legalEntityId}
       GROUP BY c."origin_id"
    )
    SELECT o."print_legal_entity_name" AS "legalEntityName",
           o."print_event_title"->>'fr' AS "eventTitle",
           o."print_ticket_type_name"->>'fr' AS "ticketTypeName",
           o."print_mention" AS "mention",
           o."print_price_cents" AS "priceCents",
           o."print_vat_rate_percent"::float8 AS "vatRatePercent",
           o."code" AS "originTicketCode",
           o."purchase_id" AS "purchaseId",
           p."state" AS "purchaseState",
           o."issued_at" AS "issuedAt",
           o."print_starts_at" AS "originStartsAt",
           f."print_starts_at" AS "finalStartsAt",
           f."print_venue_name" AS "finalVenueName",
           f."state" AS "finalState",
           f."cancellation_reason" AS "finalCancellationReason",
           f."cancelled_at" AS "finalCancelledAt",
           (coalesce(r."cents", 0))::int AS "refundDecidedCents"
      FROM "last" x
      JOIN "folie_event"."ticket" o ON o."id" = x."origin_id" AND o."legal_entity_id" = ${legalEntityId}
      JOIN "folie_event"."ticket" f ON f."id" = x."ticket_id" AND f."legal_entity_id" = ${legalEntityId}
      LEFT JOIN "folie_event"."purchase" p
        ON p."id" = o."purchase_id" AND p."legal_entity_id" = ${legalEntityId}
      LEFT JOIN "refunds" r ON r."origin_id" = x."origin_id"
     ORDER BY o."issued_at", o."code"`;
}
