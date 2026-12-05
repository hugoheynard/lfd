import type { PrismaClient } from "../../../platform/database/client/client.js";
import { COMMERCIAL_INVOICE } from "../../../invoicing/channels/body/index.js";

/** Une ligne que la recopie écrirait au registre du bloc `invoicing`. */
export interface TransferSettlementCopy {
  readonly invoiceId: string;
  readonly bankTransferRef: string;
  readonly settledAt: Date;
}

/** Une facture que la vérification de la migration refuserait. */
export interface TornTransferInvoice {
  readonly invoiceId: string;
  /** Les virements distincts que ses bons citent. */
  readonly transferIds: readonly string[];
  readonly orders: number;
  readonly settledOrders: number;
}

interface CopyRow {
  readonly invoice_id: string;
  readonly bank_transfer_id: string;
  readonly updated_at: Date;
}

interface TornRow {
  readonly invoice_id: string;
  readonly transfer_ids: readonly string[];
  readonly orders: number;
  readonly settled_orders: number;
}

/**
 * **L'essai à sec de la recopie des règlements par virement** — ce que la
 * migration `20261204180000_le_registre_des_reglements_par_virement` écrirait
 * (étape 3) et les factures que sa vérification refuserait (étape 4), par les
 * mêmes requêtes, en LECTURE seule. Il ne lit que les tables de la
 * comptabilité (`invoice_order`, `order_collection`) : il vit ici, pas dans le
 * bloc. Conduit par `prisma/invoicing-transfer-settlements.ts`.
 */
export class PrismaTransferSettlementDryRun {
  constructor(private readonly prisma: PrismaClient) {}

  /** Étape 3 : une ligne par facture dont un bon cite un virement. */
  async copies(): Promise<readonly TransferSettlementCopy[]> {
    const rows = await this.prisma.$queryRaw<readonly CopyRow[]>`
      SELECT DISTINCT ON (io."invoice_id") io."invoice_id", oc."bank_transfer_id", oc."updated_at"
        FROM "public"."invoice_order" io
        JOIN "public"."order_collection" oc ON oc."order_id" = io."order_id"
       WHERE io."invoice_type" = ${COMMERCIAL_INVOICE}
         AND oc."bank_transfer_id" IS NOT NULL
       ORDER BY io."invoice_id", oc."bank_transfer_id", oc."updated_at"`;
    return rows.map((row) => ({
      invoiceId: row.invoice_id,
      bankTransferRef: row.bank_transfer_id,
      settledAt: row.updated_at,
    }));
  }

  /** Étape 4 : deux virements, ou des bons réglés et d'autres non. */
  async tornInvoices(): Promise<readonly TornTransferInvoice[]> {
    const rows = await this.prisma.$queryRaw<readonly TornRow[]>`
      SELECT io."invoice_id",
             COALESCE(array_agg(DISTINCT oc."bank_transfer_id")
                        FILTER (WHERE oc."bank_transfer_id" IS NOT NULL), ARRAY[]::text[]) AS transfer_ids,
             count(*)::int AS orders,
             count(oc."bank_transfer_id")::int AS settled_orders
        FROM "public"."invoice_order" io
        LEFT JOIN "public"."order_collection" oc ON oc."order_id" = io."order_id"
       WHERE io."invoice_type" = ${COMMERCIAL_INVOICE}
         -- Un bon qui n'a rien à régler ne déchire pas sa facture.
         AND (oc."state" IS NULL OR oc."state" <> 'nothing_due')
       GROUP BY io."invoice_id"
      HAVING count(DISTINCT oc."bank_transfer_id") > 1
          OR (count(oc."bank_transfer_id") > 0 AND count(oc."bank_transfer_id") < count(*))
       ORDER BY io."invoice_id"`;
    return rows.map((row) => ({
      invoiceId: row.invoice_id,
      transferIds: row.transfer_ids,
      orders: row.orders,
      settledOrders: row.settled_orders,
    }));
  }
}
