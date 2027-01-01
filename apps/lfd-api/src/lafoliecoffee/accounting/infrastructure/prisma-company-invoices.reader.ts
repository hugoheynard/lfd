import { Injectable } from "@nestjs/common";

import { PayerInvoices } from "../../../invoicing/channels/readings/payer-invoices.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { Invoice } from "../../../invoicing/channels/body/index.js";
import { CompanyInvoicesReader } from "../domain/ports/company-invoices.reader.js";
import { invoicesOfRecords } from "../../../invoicing/channels/readings/index.js";

/**
 * Le mur de « Mes factures » : `payer_company_id` = la société, OU une pièce
 * dont TOUS les bons (`invoice_order`) ont été passés par elle
 * (`orders.company_id`). La jointure `invoice_order` × `orders` est à
 * l'application (`visibleInvoiceIds`) ; le canal de la facture applique
 * « payeur ou ajoutée » (`PayerInvoices`).
 *
 * 🔴 **Tous, pas un seul.** Une facture groupée est au nom du principal et
 * porte les bons de tous ses sites : l'ouvrir au site qui y a un bon lui
 * montrerait les commandes, les quantités et les montants de ses frères
 * (décidé par Hugo le 2026-11-11). Un site lit donc la pièce qui ne porte que
 * ses commandes — la facture carte de son propre paiement, émise au principal
 * quand il suit sa facturation — et jamais la pièce qu'il partage.
 *
 * La commande passée par un particulier reste la sienne quand elle est ensuite
 * rattachée à une société : sa facture porte son nom et son adresse, et la
 * société ne la lit pas. Un tel bon compte comme celui d'un autre.
 */
@Injectable()
export class PrismaCompanyInvoicesReader extends CompanyInvoicesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payerInvoices: PayerInvoices,
  ) {
    super();
  }

  async visibleTo(companyId: string, onlyIds?: readonly string[]): Promise<readonly Invoice[]> {
    const records = await this.payerInvoices.of({
      payerRef: companyId,
      alsoIds: await this.visibleInvoiceIds(companyId, null),
      ...(onlyIds === undefined ? {} : { onlyIds }),
    });
    // Les plus récentes d'abord : le canal rend l'ordre croissant des numéros.
    return (await invoicesOfRecords(records)).reverse();
  }

  async oneVisibleTo(invoiceId: string, companyId: string): Promise<Invoice | null> {
    const records = await this.payerInvoices.of({
      payerRef: companyId,
      alsoIds: await this.visibleInvoiceIds(companyId, invoiceId),
      onlyIds: [invoiceId],
    });
    const [invoice] = await invoicesOfRecords(records);
    return invoice ?? null;
  }

  /**
   * Les pièces dont tous les bons sont à la société (une seule si `invoiceId`).
   *
   * On part des bons de la société — la requête reste bornée par elle — puis on
   * écarte la pièce qui en porte un autre : celui d'une autre société, d'un
   * particulier, ou un bon de particulier rattaché depuis.
   */
  private async visibleInvoiceIds(
    companyId: string,
    invoiceId: string | null,
  ): Promise<readonly string[]> {
    const rows = await this.prisma.$queryRaw<readonly { readonly invoice_id: string }[]>`
      SELECT DISTINCT io."invoice_id"
        FROM "public"."invoice_order" io
        JOIN "public"."orders" o ON o."id" = io."order_id"
       WHERE o."company_id" = ${companyId}
         AND o."clientele"::text IS DISTINCT FROM 'public'
         AND (${invoiceId}::text IS NULL OR io."invoice_id" = ${invoiceId})
         AND NOT EXISTS (
               SELECT 1
                 FROM "public"."invoice_order" other
                 JOIN "public"."orders" stranger ON stranger."id" = other."order_id"
                WHERE other."invoice_id" = io."invoice_id"
                  AND (stranger."company_id" IS DISTINCT FROM ${companyId}
                       OR stranger."clientele"::text = 'public'))`;
    return rows.map((row) => row.invoice_id);
  }
}
