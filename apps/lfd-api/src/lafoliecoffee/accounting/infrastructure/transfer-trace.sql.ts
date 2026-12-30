import type { InvoiceHeader } from "../../../invoicing/channels/readings/invoice-record.js";
import { Prisma } from "../../../platform/database/client/client.js";
import { COMMERCIAL_INVOICE } from "../../../invoicing/channels/body/index.js";

/**
 * **Le payeur de la facture `i` est passé au virement depuis son émission,
 * sans mandat pour la prélever**, et aucun lot ne l'a prise : le dernier
 * moyen vivant de sa fiche (programmé compris) est le virement, il n'a aucun
 * mandat actif, et aucun de ses bons n'est dans un lot, prélevé, retourné,
 * passé en perte ou réglé autrement — un bon `nothing_due` (rien à régler,
 * une facture mixte 50 € + 0 €) ne la retient pas. Une facture libre n'a pas de
 * bon : c'est son propre suivi qui le dit. La même règle que le lot de prélèvement
 * (`currentMeansOf`, `collection-assembly.ts`), qui laisse alors la facture :
 * elle se suit et se règle comme un virement (Hugo, 2026-12-01). Avec un
 * mandat actif, elle reste prélevée (K2) et n'entre pas ici.
 */
export const PAYER_MOVED_TO_TRANSFER_OF_INVOICE_I = Prisma.sql`(
  COALESCE((
    SELECT m."means"
      FROM "public"."payer_collection_means" m
     WHERE m."legal_entity_id" = i."legal_entity_id"
       AND m."payer_company_id" = i."payer_company_id"
       AND m."cancelled_at" IS NULL
     ORDER BY m."effective_from" DESC
     LIMIT 1) = 'bank_transfer', FALSE)
  AND NOT EXISTS (
    SELECT 1
      FROM "public"."payment_mandates" pm
     WHERE pm."company_id" = i."payer_company_id"
       AND pm."status" = 'active')
  AND NOT EXISTS (
    SELECT 1
      FROM "public"."invoice_order" io
      JOIN "public"."order_collection" oc ON oc."order_id" = io."order_id"
     WHERE io."invoice_id" = i."id"
       AND io."invoice_type" = ${COMMERCIAL_INVOICE}
       AND oc."state" NOT IN ('due', 'excluded', 'nothing_due'))
  AND NOT EXISTS (
    SELECT 1
      FROM "public"."invoice_collection" ic
     WHERE ic."invoice_id" = i."id"
       AND ic."state" NOT IN ('due', 'excluded')))`;

/**
 * **Les pièces données, sous l'alias `i`** — l'identifiant, la société et le
 * payeur de chaque tête lue au canal de la facture, déroulés en une table
 * (`unnest`). Les deux fragments ci-dessus s'y évaluent tels quels, sur les
 * seules tables de l'application : la jointure avec `invoice` est coupée en
 * deux.
 */
export function invoicesAsI(headers: readonly InvoiceHeader[]): Prisma.Sql {
  return Prisma.sql`unnest(
      ${headers.map((header) => header.id)}::text[],
      ${headers.map((header) => header.legalEntityId)}::text[],
      ${headers.map((header) => header.payerCompanyId)}::text[]
    ) AS i("id", "legal_entity_id", "payer_company_id")`;
}
