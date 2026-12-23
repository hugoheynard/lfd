import { Prisma } from "../../../../platform/database/client/client.js";

/**
 * Les requêtes du bilan (`plan-e5.md`, § 6.5). Un billet réémis par un report
 * ne compte pas une vente de plus : il remplace son billet d'avant, annulé
 * sous le motif `rescheduled` — d'où « émis » sans les réémis, et « annulés »
 * sans les reportés. Une chaîne de reports n'a donc qu'un billet qui tient ou
 * qui est annulé autrement, quel que soit le nombre de reports. Un billet donné
 * (`transferred`) suit la même règle : ni une vente, ni une annulation. « Réémis »
 * ne compte que les reports : chacun annule un billet sous `rescheduled`.
 *
 * Une revente (`resold`, `plan-e6.md`, § 6.6) annule un billet et en émet un autre
 * pour la même place : l'ancien se retire des émis et des annulés, et la place
 * compte une fois, au prix du dernier acheteur.
 */
export function ticketsOf(eventId: string, legalEntityId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT k."kind",
           (count(*) FILTER (WHERE k."reissued_from" IS NULL)
            - count(*) FILTER (WHERE k."cancellation_reason" = 'resold'))::int AS "issued",
           (count(*) FILTER (WHERE k."state" IN ('valid', 'used')))::int AS "standing",
           (count(*) FILTER (WHERE k."state" = 'used'))::int AS "used",
           (count(*) FILTER (WHERE k."state" = 'cancelled'
                              AND k."cancellation_reason" NOT IN ('rescheduled', 'transferred', 'resold')))::int AS "cancelled",
           (count(*) FILTER (WHERE k."cancellation_reason" = 'rescheduled'))::int AS "reissued",
           (coalesce(sum(CASE k."kind" WHEN 'sold' THEN k."print_price_cents"
                                       WHEN 'offered' THEN o."value_cents"
                                       ELSE 0 END)
                     FILTER (WHERE k."state" IN ('valid', 'used')), 0))::int AS "valueCents"
      FROM (SELECT t.*,
                   CASE WHEN t."purchase_id" IS NOT NULL THEN 'sold'
                        WHEN t."offer_id" IS NOT NULL OR t."reissued_offer_id" IS NOT NULL THEN 'offered'
                        ELSE 'free' END AS "kind"
              FROM "folie_event"."ticket" t
             WHERE t."event_id" = ${eventId} AND t."legal_entity_id" = ${legalEntityId}) k
      LEFT JOIN "folie_event"."ticket_offer" o
        ON o."id" = coalesce(k."offer_id", k."reissued_offer_id") AND o."legal_entity_id" = k."legal_entity_id"
     GROUP BY k."kind"`;
}

/** Les billets qu'une décision de remboursement rend. */
export function refundedTicketsOf(eventId: string, legalEntityId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT (count(*))::int AS "count"
      FROM "folie_event"."refund_decision_line" l
      JOIN "folie_event"."refund_decision" d ON d."id" = l."decision_id"
     WHERE d."event_id" = ${eventId} AND d."legal_entity_id" = ${legalEntityId}`;
}

/**
 * Les reventes : ce que les acheteurs ont payé, et ce qui est dû aux vendeurs,
 * remboursé ou non. L'argent est déjà dans la recette ({@link moneyOf}) : ceci dit
 * d'où il vient, et ne s'y ajoute pas.
 */
export function resalesOf(eventId: string, legalEntityId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT (count(*))::int AS "count",
           (coalesce(sum(l."sold_cents"), 0))::int AS "soldCents",
           (coalesce(sum(l."due_cents"), 0))::int AS "dueCents"
      FROM "folie_event"."resale_listing" l
     WHERE l."event_id" = ${eventId} AND l."legal_entity_id" = ${legalEntityId} AND l."state" = 'sold'`;
}

/**
 * Les compteurs de la porte, sommés sur les séances de l'événement, reportées
 * comprises. Les séances se lisent sur les accès de porte, qui sont à la
 * billetterie (la séance est au programme) : un compteur ne naît que d'un
 * passage, et un passage que d'un accès ouvert à sa séance.
 */
export function presenceOf(eventId: string, legalEntityId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT (coalesce(sum(p."ticket_entries"), 0))::int AS "ticketEntries",
           (coalesce(sum(p."walk_ins"), 0))::int AS "walkIns",
           (coalesce(sum(p."exits"), 0))::int AS "exits"
      FROM "folie_event"."door_presence" p
     WHERE p."legal_entity_id" = ${legalEntityId}
       AND p."session_id" IN (SELECT a."session_id" FROM "folie_event"."door_access" a
                               WHERE a."event_id" = ${eventId} AND a."legal_entity_id" = ${legalEntityId})`;
}

/**
 * La recette par taux : le prix payé des billets vendus (réémis exclus : le
 * prix suit le billet, il n'est pas payé deux fois), et ce que les lignes de
 * décision rendent, au taux recopié du billet.
 */
export function ratesOf(eventId: string, legalEntityId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT x."rate"::float8 AS "vatRatePercent",
           (sum(x."collected"))::int AS "collectedCents",
           (sum(x."decided"))::int AS "refundDecidedCents"
      FROM (SELECT t."print_vat_rate_percent" AS "rate", t."print_price_cents" AS "collected", 0 AS "decided"
              FROM "folie_event"."ticket" t
             WHERE t."event_id" = ${eventId} AND t."legal_entity_id" = ${legalEntityId}
               AND t."purchase_id" IS NOT NULL AND t."reissued_from" IS NULL
            UNION ALL
            SELECT l."vat_rate_percent", 0, l."amount_cents"
              FROM "folie_event"."refund_decision_line" l
              JOIN "folie_event"."refund_decision" d ON d."id" = l."decision_id"
             WHERE d."event_id" = ${eventId} AND d."legal_entity_id" = ${legalEntityId}) x
     GROUP BY x."rate"
     ORDER BY x."rate" NULLS LAST`;
}

/**
 * L'argent, commande par commande. Une décision `paid_unfulfilled` n'a pas de
 * ligne (aucun billet) : elle rend tout l'encaissé de la commande. « À rendre »
 * se juge par commande — ce que `payment` a rendu sur l'une ne couvre pas ce
 * qui est dû sur une autre.
 */
export function moneyOf(eventId: string, legalEntityId: string): Prisma.Sql {
  return Prisma.sql`
    WITH ${perPurchase([legalEntityId], Prisma.sql`= ${eventId}`)}
    SELECT ${MONEY} FROM "per_purchase"`;
}

/**
 * Le même calcul sur toutes les soirées, une ligne par société qui a encaissé, pour
 * la première page (`tableau-de-bord.md`). Sans société, aucune ligne.
 */
export function moneyByCompany(legalEntityIds: readonly string[]): Prisma.Sql {
  return Prisma.sql`
    WITH ${perPurchase(legalEntityIds, Prisma.sql`IS NOT NULL`)}
    SELECT "legal_entity_id" AS "legalEntityId", ${MONEY} FROM "per_purchase"
     GROUP BY "legal_entity_id"
     ORDER BY "legal_entity_id"`;
}

/**
 * Chaque commande payée, ce qu'on a décidé d'en rendre et ce qui l'est.
 *
 * @param event ce que `event_id` doit vérifier. Le mur est sur les deux tables lues ;
 * les autres s'y joignent société comprise.
 */
function perPurchase(legalEntityIds: readonly string[], event: Prisma.Sql): Prisma.Sql {
  const companies = Prisma.sql`= ANY(${[...legalEntityIds]}::text[])`;
  return Prisma.sql`"decided" AS (
      SELECT d."purchase_id",
             coalesce(sum(l."amount_cents"), 0) AS "lines_cents",
             bool_or(d."reason" = 'paid_unfulfilled') AS "unfulfilled"
        FROM "folie_event"."refund_decision" d
        LEFT JOIN "folie_event"."refund_decision_line" l ON l."decision_id" = d."id"
       WHERE d."event_id" ${event} AND d."legal_entity_id" ${companies}
       GROUP BY d."purchase_id"
    ), "per_purchase" AS (
      SELECT p."legal_entity_id", p."total_cents", p."state",
             NOT EXISTS (SELECT 1 FROM "folie_event"."ticket" t
                          WHERE t."purchase_id" = p."id" AND t."legal_entity_id" = p."legal_entity_id") AS "unticketed",
             CASE WHEN dc."unfulfilled" THEN p."total_cents" ELSE coalesce(dc."lines_cents", 0) END AS "decided",
             coalesce(r."refunded_cents", 0) AS "refunded"
        FROM "folie_event"."purchase" p
        LEFT JOIN "decided" dc ON dc."purchase_id" = p."id"
        LEFT JOIN "folie_event"."order_refund" r
          ON r."purchase_id" = p."id" AND r."legal_entity_id" = p."legal_entity_id"
       WHERE p."event_id" ${event} AND p."legal_entity_id" ${companies}
         AND p."paid_at" IS NOT NULL
    )`;
}

/** En `float8`, exact jusqu'à 2^53 centimes : un `int4` déborderait à 21 millions d'euros cumulés. */
const MONEY = Prisma.sql`
           (count(*))::int AS "paidPurchases",
           (coalesce(sum("total_cents"), 0))::float8 AS "collectedCents",
           (coalesce(sum("total_cents") FILTER (WHERE "unticketed"), 0))::float8 AS "unticketedCents",
           (coalesce(sum("decided"), 0))::float8 AS "refundDecidedCents",
           (coalesce(sum("refunded"), 0))::float8 AS "refundedCents",
           (coalesce(sum(greatest("decided" - "refunded", 0)), 0))::float8 AS "toRefundCents",
           (count(*) FILTER (WHERE "state" = 'refunded_by_hand'))::int AS "refundedByHandPurchases",
           (coalesce(sum("total_cents") FILTER (WHERE "state" = 'refunded_by_hand'), 0))::float8
             AS "refundedByHandCollectedCents"`;
