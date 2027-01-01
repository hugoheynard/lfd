import type {
  CollectionExclusionView,
  CollectionInvoiceExclusionView,
} from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { InvoiceHeaders } from "../../../invoicing/channels/readings/invoice-headers.js";
import { PrintableIdentity } from "../../../legal-entities/channels/readings/printable-identity.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { readPace } from "../../../platform/database/read-pace.js";
import { LegalEntityNotFoundError } from "../domain/errors/accounting-errors.js";
import { EntityCollectionSettingsMissingError } from "../domain/errors/entity-settings-errors.js";
import { isBatchDepositable } from "../domain/entities/collection-batch-depositability.js";
import {
  CollectionBatchReader,
  type StoredBatchFile,
  type StoredBatchView,
} from "../domain/ports/collection-batch.reader.js";
import type { BatchCsvLine } from "../domain/services/collection-batch-csv.js";
import { excludedOrderName } from "../domain/services/excluded-order-name.js";
import { periodLabelOf } from "../domain/services/invoicing-closures.js";
import type { LotPayerRef } from "../domain/services/lot-payer-modes.js";
import { batchCalendar, lineNotice, storedRejection } from "./collection-batch-views.js";
import { invoiceHeaderLookup } from "./invoice-header-lookup.js";

import { invoicePayerName } from "./invoice-payer-name.js";

/**
 * Lecture des lots — jamais le fichier dans la liste, il est lourd. Le SIREN
 * du créancier se lit au canal de la société (`PrintableIdentity`), le
 * numéro et le payeur des pièces au canal de la facture (`InvoiceHeaders`).
 */
@Injectable()
export class PrismaCollectionBatchReader extends CollectionBatchReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identities: PrintableIdentity,
    private readonly headers: InvoiceHeaders,
  ) {
    super();
  }

  async list(legalEntityId: string): Promise<readonly StoredBatchView[]> {
    const start = readPace();
    const [rows, cutoff] = await Promise.all([
      start(() =>
        this.prisma.collectionBatch.findMany({
          where: { legalEntityId },
          orderBy: [{ constitutedAt: "desc" }, { scheme: "asc" }],
          select: {
            id: true,
            scheme: true,
            cycleStartsAt: true,
            cycleClosesAt: true,
            status: true,
            constitutedAt: true,
            constitutedBy: true,
            depositedAt: true,
            cancelledAt: true,
            rejectedAt: true,
            rejectedByStaffId: true,
            rejectionReason: true,
            lastDownloadedAt: true,
            unmandatedCompanies: true,
            requestedCollectionDay: true,
            postponedFromDay: true,
            lines: {
              orderBy: { rank: "asc" },
              select: {
                rank: true,
                debtorName: true,
                amountCents: true,
                ordersTotalCents: true,
                orderCount: true,
                priorOrderCount: true,
                manualInvoicesCents: true,
                manualInvoiceCount: true,
                debtorCompanyId: true,
                statement: { select: { id: true } },
                invoices: { select: { invoiceId: true } },
              },
            },
            notices: {
              select: {
                lineRank: true,
                kind: true,
                status: true,
                recipientEmail: true,
                sentAt: true,
                failure: true,
              },
            },
          },
        }),
      ),
      // Le cut-off ACTUEL de l'entité, le même pour tous ses lots.
      start(() =>
        this.prisma.entityCollectionSettings.findUnique({
          where: { legalEntityId },
          select: { depositCutoffBusinessDays: true, depositCutoffTime: true },
        }),
      ),
    ]);
    if (cutoff === null && rows.length > 0) {
      throw new EntityCollectionSettingsMissingError(legalEntityId);
    }
    const invoiceIdsOf = (batches: typeof rows): string[] =>
      batches.flatMap((row) =>
        row.lines.flatMap((line) => line.invoices.map((link) => link.invoiceId)),
      );
    const [invoiceOf, unsent] = await Promise.all([
      start(() => invoiceHeaderLookup(this.headers, invoiceIdsOf(rows))),
      start(() => this.unsentAmong(invoiceIdsOf(rows.filter((r) => r.status === "constituted")))),
    ]);
    return rows.map((row) => ({
      id: row.id,
      manualInvoiceCount: row.lines.reduce((sum, line) => sum + line.manualInvoiceCount, 0),
      unsentInvoiceNumbers: row.lines
        .flatMap((line) => line.invoices)
        .filter((link) => unsent.has(link.invoiceId))
        .map((link) => invoiceOf(link.invoiceId).number)
        .sort((left, right) => left.localeCompare(right)),
      scheme: row.scheme,
      cycleStartsAt: row.cycleStartsAt.toISOString(),
      cycleClosesAt: row.cycleClosesAt.toISOString(),
      periodLabel: periodLabelOf({ startsAt: row.cycleStartsAt, closesAt: row.cycleClosesAt }),
      status: row.status,
      constitutedAt: row.constitutedAt.toISOString(),
      // Le genre de l'auteur, jamais sa fiche : « préparé automatiquement »
      // ne se joint pas à l'annuaire (PA3).
      constitutedBy: row.constitutedBy === "system" ? "system" : "staff",
      depositedAt: row.depositedAt?.toISOString() ?? null,
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
      rejection: storedRejection(row.rejectedAt, row.rejectedByStaffId, row.rejectionReason),
      lastDownloadedAt: row.lastDownloadedAt?.toISOString() ?? null,
      lineCount: row.lines.length,
      orderCount: row.lines.reduce((sum, line) => sum + line.orderCount, 0),
      totalCents: row.lines.reduce((sum, line) => sum + line.amountCents, 0),
      unmandatedCompanies: row.unmandatedCompanies,
      depositable: isBatchDepositable(row.lines.length),
      ...batchCalendar(row.requestedCollectionDay, cutoff),
      postponedFromDay: row.postponedFromDay?.toISOString().slice(0, 10) ?? null,
      payerRefs: row.lines.flatMap((line): readonly LotPayerRef[] =>
        line.invoices.length === 0
          ? [{ payerCompanyId: line.debtorCompanyId, invoiceId: null }]
          : line.invoices.map((link) => ({
              payerCompanyId: invoiceOf(link.invoiceId).payerCompanyId,
              invoiceId: link.invoiceId,
            })),
      ),
      // Un lot d'avant F3 n'a pas d'arrêté : `null`, jamais un identifiant inventé.
      lines: row.lines.map((line) => ({
        rank: line.rank,
        debtorName: line.debtorName,
        amountCents: line.amountCents,
        ordersTotalCents: line.ordersTotalCents,
        billingStatementId: line.statement?.id ?? null,
        invoiceNumbers: line.invoices
          .map((link) => invoiceOf(link.invoiceId).number)
          .sort((left, right) => left.localeCompare(right)),
        invoiceIds: line.invoices.map((link) => link.invoiceId),
        priorOrderCount: line.priorOrderCount,
        manualInvoicesCents: line.manualInvoicesCents,
        // Un lot d'avant PA2 n'a pas d'avis : `null`, et il ne se dépose pas.
        notice: lineNotice(row.notices, line.rank),
      })),
    }));
  }

  async exclusions(): Promise<readonly CollectionExclusionView[]> {
    const rows = await this.prisma.orderCollection.findMany({
      where: { state: "excluded" },
      select: { orderId: true, amountCents: true, exclusionReason: true },
    });
    const orders = await this.prisma.order.findMany({
      where: { id: { in: rows.map((row) => row.orderId) } },
      select: {
        id: true,
        orderNumber: true,
        createdAt: true,
        company: { select: { raisonSociale: true, enseigne: true } },
        billedCompany: { select: { raisonSociale: true } },
      },
    });
    const orderOf = new Map(orders.map((order) => [order.id, order]));
    return rows
      .flatMap((row) => {
        const order = orderOf.get(row.orderId);
        if (order === undefined || row.exclusionReason === null) {
          return [];
        }
        return [
          {
            orderId: row.orderId,
            orderNumber: order.orderNumber,
            companyName: excludedOrderName({
              legalName: order.company?.raisonSociale,
              payerLegalName: order.billedCompany?.raisonSociale,
              tradeName: order.company?.enseigne,
            }),
            placedAt: order.createdAt.toISOString(),
            amountCents: row.amountCents,
            reason: row.exclusionReason,
          },
        ];
      })
      .sort((left, right) => left.placedAt.localeCompare(right.placedAt));
  }

  async invoiceExclusions(
    legalEntityId: string,
  ): Promise<readonly CollectionInvoiceExclusionView[]> {
    const rows = await this.prisma.invoiceCollection.findMany({
      where: { state: "excluded" },
      orderBy: [{ issuedAt: "asc" }, { invoiceId: "asc" }],
    });
    const headers = await this.headers.byIds(rows.map((row) => row.invoiceId));
    const nameOf = new Map(
      headers
        .filter((header) => header.legalEntityId === legalEntityId)
        .map((header) => [header.id, invoicePayerName(header.id, header.buyer)]),
    );
    return rows.flatMap((row) => {
      const companyName = nameOf.get(row.invoiceId);
      return companyName === undefined || row.exclusionReason === null
        ? []
        : [
            {
              invoiceId: row.invoiceId,
              invoiceNumber: row.invoiceNumber,
              companyName,
              issuedAt: row.issuedAt.toISOString(),
              amountCents: row.amountCents,
              reason: row.exclusionReason,
            },
          ];
    });
  }

  /**
   * Les factures LIBRES dont l'e-mail est retenu (`period_closes_at` nul). Celles
   * du mois ont leur propre étape, « Envoyer aux clients ».
   */
  private async unsentAmong(invoiceIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (invoiceIds.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.invoiceNoticeHold.findMany({
      where: { invoiceId: { in: [...invoiceIds] }, sentAt: null, periodClosesAt: null },
      select: { invoiceId: true },
    });
    return new Set(rows.map((row) => row.invoiceId));
  }

  async file(batchId: string): Promise<StoredBatchFile | null> {
    const row = await this.prisma.collectionBatch.findUnique({
      where: { id: batchId },
      select: {
        id: true,
        legalEntityId: true,
        scheme: true,
        cycleClosesAt: true,
        requestedCollectionDay: true,
        status: true,
        unmandatedCompanies: true,
        xml: true,
        fileSha256: true,
        _count: { select: { lines: true } },
      },
    });
    if (row === null) {
      return null;
    }
    const creditor = await this.identities.of(row.legalEntityId);
    if (creditor === null) {
      throw new LegalEntityNotFoundError(row.legalEntityId);
    }
    return {
      batchId: row.id,
      legalEntityId: row.legalEntityId,
      scheme: row.scheme,
      creditorSiren: creditor.siren,
      collectionDay: row.requestedCollectionDay?.toISOString().slice(0, 10) ?? null,
      debitCount: row._count.lines,
      cycleClosesAt: row.cycleClosesAt,
      depositable: isBatchDepositable(row._count.lines),
      status: row.status,
      xml: row.xml,
      fileSha256: row.fileSha256,
    };
  }

  async auditLines(batchId: string): Promise<readonly BatchCsvLine[]> {
    const lines = await this.prisma.collectionBatchLine.findMany({
      where: { batchId },
      orderBy: { rank: "asc" },
      include: { orders: { select: { orderId: true } } },
    });
    const orderIds = lines.flatMap((line) => line.orders.map((order) => order.orderId));
    const orders = await this.prisma.order.findMany({
      where: { id: { in: orderIds } },
      select: { id: true, orderNumber: true },
    });
    const numberOf = new Map(orders.map((order) => [order.id, order.orderNumber]));
    return lines.map((line) => ({
      rank: line.rank,
      endToEndId: line.endToEndId,
      debtorName: line.debtorName,
      debtorIbanLast4: line.debtorIbanLast4,
      mandateReference: line.mandateReference,
      sequence: line.sequence,
      amountCents: line.amountCents,
      ordersTotalCents: line.ordersTotalCents,
      orderCount: line.orderCount,
      priorOrderCount: line.priorOrderCount,
      manualInvoicesCents: line.manualInvoicesCents,
      orderNumbers: line.orders
        .flatMap((order) => numberOf.get(order.orderId) ?? [])
        .sort((left, right) => left.localeCompare(right)),
    }));
  }
}
