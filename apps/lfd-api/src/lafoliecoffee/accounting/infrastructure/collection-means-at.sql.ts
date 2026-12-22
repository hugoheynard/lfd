import { Prisma } from "../../../platform/database/client/client.js";
import { DEFAULT_COLLECTION_MEANS } from "../domain/value-objects/collection-means.js";

/** Le payeur, l'instant et l'entité d'une question posée en SQL. */
export interface MeansSqlSubject {
  /** L'expression SQL de l'identifiant du payeur. */
  readonly payer: Prisma.Sql;
  /** L'expression SQL d'un `timestamptz`. */
  readonly instant: Prisma.Sql;
  readonly legalEntityId: string;
  /** Ce qu'on rend pour un payeur dont personne n'a choisi le moyen. */
  readonly unconfirmed: string;
}

/**
 * **Le moyen d'encaissement d'un payeur à un instant, en SQL** — la traduction
 * de `collectionMeansAt` (`domain/services/collection-means-timeline.ts`) : le
 * dernier segment vivant qui a pris effet, sinon le prélèvement. Un payeur sans
 * aucun choix ni mandat actif chez l'entité est à part, comme
 * `isMeansUnconfirmed` ; dès qu'il a choisi, son passé se relit au prélèvement.
 * Les règles et leur traduction changent ensemble.
 *
 * Publié pour les rapports qui classent des commandes par moyen sans les
 * charger une à une.
 */
export function collectionMeansAtSql(subject: MeansSqlSubject): Prisma.Sql {
  const { payer, instant, legalEntityId, unconfirmed } = subject;
  const chosenByPayer = Prisma.sql`FROM "public"."payer_collection_means" "pcm"
     WHERE "pcm"."payer_company_id" = ${payer}
       AND "pcm"."legal_entity_id" = ${legalEntityId}
       AND "pcm"."cancelled_at" IS NULL`;
  return Prisma.sql`COALESCE(
    (SELECT "pcm"."means" ${chosenByPayer}
        AND "pcm"."effective_from" <= ${instant}
      ORDER BY "pcm"."effective_from" DESC
      LIMIT 1),
    CASE WHEN EXISTS (SELECT 1 ${chosenByPayer})
        OR EXISTS (
          SELECT 1 FROM "public"."payment_mandates" "pm"
           WHERE "pm"."company_id" = ${payer}
             AND "pm"."creditor_id" = ${legalEntityId}
             AND "pm"."status" = 'active')
      THEN ${DEFAULT_COLLECTION_MEANS} ELSE ${unconfirmed} END)`;
}
