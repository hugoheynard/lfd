import type { InvoiceHeader } from "../../../invoicing/channels/readings/invoice-record.js";
import { Prisma } from "../../../platform/database/client/client.js";
import { COMMERCIAL_INVOICE } from "../../../invoicing/invoice/domain/entities/invoice.types.js";

/**
 * **La trace du virement sur les bons**, pour la facture d'alias `i` : le
 * virement que ses bons citent (`order_collection.bank_transfer_id`, posé ⇔
 * `settled_by_transfer`), ou `NULL`. Un bon n'est porté que par une facture
 * 380 (`invoice_order_invoiced_once`) : la trace d'un bon est celle de sa
 * facture, jamais d'un avoir qui le recite.
 *
 * C'est la facturation qui sait ce qu'elle a réglé : elle le lit sur ses
 * propres tables, sans lire celles du bloc `payment` (plan
 * `documentation/payment/le-bloc-payment.md`).
 */
/**
 * **Le payeur de la facture `i` est passé au virement depuis son émission,
 * sans mandat pour la prélever**, et aucun lot ne l'a prise : le dernier
 * moyen vivant de sa fiche (programmé compris) est le virement, il n'a aucun
 * mandat actif, et aucun de ses bons n'est dans un lot, prélevé, retourné,
 * passé en perte ou réglé autrement. La même règle que le lot de prélèvement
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
       AND oc."state" NOT IN ('due', 'excluded')))`;

export const SETTLING_TRANSFER_OF_INVOICE_I = Prisma.sql`(
  SELECT oc."bank_transfer_id"
    FROM "public"."invoice_order" io
    JOIN "public"."order_collection" oc ON oc."order_id" = io."order_id"
   WHERE io."invoice_id" = i."id"
     AND io."invoice_type" = ${COMMERCIAL_INVOICE}
     AND oc."bank_transfer_id" IS NOT NULL
   ORDER BY oc."bank_transfer_id"
   LIMIT 1)`;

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
