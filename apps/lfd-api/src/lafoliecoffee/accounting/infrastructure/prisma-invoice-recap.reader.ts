import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  InvoiceRecapReader,
  type RecapCollection,
  type RecapInvoice,
} from "../domain/ports/invoice-recap.reader.js";
import { INVOICE_ROW_INCLUDE, toInvoice } from "./invoice.mapper.js";
import { LIVE_BATCH_STATUS } from "./live-batch-status.js";

/**
 * Un retour encore en attente, ou passé en perte : l'argent n'est pas venu.
 * `represented` et `settled_otherwise` disent qu'il a été repris ou réglé.
 */
const UNRESOLVED_RETURNS: ReadonlySet<string> = new Set(["pending", "written_off"]);

/**
 * Trois requêtes, quel que soit le nombre de pièces : les pièces du mois, les
 * enseignes de leurs payeurs, les lots vivants qui les prélèvent. Les pièces
 * sont relues par `Invoice.restore`, comme partout.
 */
@Injectable()
export class PrismaInvoiceRecapReader extends InvoiceRecapReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async issuedBetween(fromDay: string, toDay: string): Promise<readonly RecapInvoice[]> {
    const rows = await this.prisma.invoice.findMany({
      where: { issuedOn: { gte: new Date(fromDay), lt: new Date(toDay) } },
      include: INVOICE_ROW_INCLUDE,
      orderBy: [{ issuedOn: "asc" }, { number: "asc" }],
    });
    const [tradeNames, collections] = await Promise.all([
      this.tradeNamesOf([...new Set(rows.map((row) => row.payerCompanyId))]),
      this.collectionsOf(rows.map((row) => row.id)),
    ]);
    return rows.map((row) => ({
      invoice: toInvoice(row),
      tradeName: tradeNames.get(row.payerCompanyId) ?? null,
      collection: collections.get(row.id) ?? null,
    }));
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
