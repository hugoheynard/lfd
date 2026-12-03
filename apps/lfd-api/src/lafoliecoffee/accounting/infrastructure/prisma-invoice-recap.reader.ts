import { Injectable } from "@nestjs/common";

import { InvoiceRecap } from "../../../invoicing/channels/readings/invoice-recap.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  InvoiceRecapReader,
  type RecapCollection,
  type RecapInvoice,
} from "../domain/ports/invoice-recap.reader.js";
import { invoicesOfRecords } from "../../../invoicing/invoice/infrastructure/invoice-records.js";
import { LIVE_BATCH_STATUS } from "./live-batch-status.js";

/**
 * Un retour encore en attente, ou passé en perte : l'argent n'est pas venu.
 * `represented` et `settled_otherwise` disent qu'il a été repris ou réglé.
 */
const UNRESOLVED_RETURNS: ReadonlySet<string> = new Set(["pending", "written_off"]);

/**
 * Quatre requêtes, quel que soit le nombre de pièces : les pièces du mois au
 * canal de la facture (`InvoiceRecap`) et leurs bons, les enseignes de leurs
 * payeurs, les lots vivants qui les prélèvent. Les pièces sont relues par
 * `Invoice.restore`, comme partout.
 */
@Injectable()
export class PrismaInvoiceRecapReader extends InvoiceRecapReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recap: InvoiceRecap,
  ) {
    super();
  }

  async issuedBetween(fromDay: string, toDay: string): Promise<readonly RecapInvoice[]> {
    const rows = await this.recap.issuedBetween(fromDay, toDay);
    const [invoices, tradeNames, collections] = await Promise.all([
      invoicesOfRecords(rows),
      this.tradeNamesOf([...new Set(rows.map((row) => row.payerCompanyId))]),
      this.collectionsOf(rows.map((row) => row.id)),
    ]);
    return invoices.map((invoice) => {
      const { id, buyer } = invoice.toState();
      return {
        invoice,
        tradeName: tradeNames.get(buyer.companyId) ?? null,
        collection: collections.get(id) ?? null,
      };
    });
  }

  private async tradeNamesOf(companyIds: readonly string[]): Promise<Map<string, string | null>> {
    const companies = await this.prisma.company.findMany({
      where: { id: { in: [...companyIds] } },
      select: { id: true, enseigne: true },
    });
    return new Map(
      companies.map((company) => [
        company.id,
        company.enseigne.trim() === "" ? null : company.enseigne,
      ]),
    );
  }

  private async collectionsOf(
    invoiceIds: readonly string[],
  ): Promise<Map<string, RecapCollection>> {
    const links = await this.prisma.collectionBatchLineInvoice.findMany({
      where: { invoiceId: { in: [...invoiceIds] }, line: { batch: { status: LIVE_BATCH_STATUS } } },
      select: {
        invoiceId: true,
        line: {
          select: {
            bankReturn: { select: { resolution: true } },
            batch: {
              select: {
                legalEntityId: true,
                cycleClosesAt: true,
                requestedCollectionDay: true,
                constitutedAt: true,
              },
            },
          },
        },
      },
    });
    // Le plus récent l'emporte, si une facture a été reprise dans un second lot vivant.
    const sorted = [...links].sort(
      (a, b) => a.line.batch.constitutedAt.getTime() - b.line.batch.constitutedAt.getTime(),
    );
    return new Map(
      sorted.map(({ invoiceId, line: { batch, bankReturn } }) => [
        invoiceId,
        {
          legalEntityId: batch.legalEntityId,
          cycleClosesAt: batch.cycleClosesAt,
          collectionDay: batch.requestedCollectionDay?.toISOString().slice(0, 10) ?? null,
          unresolvedReturn: bankReturn !== null && UNRESOLVED_RETURNS.has(bankReturn.resolution),
        },
      ]),
    );
  }
}
