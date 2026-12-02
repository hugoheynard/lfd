import type {
  CollectionBatchView,
  CollectionExclusionView,
  CollectionLineNoticeView,
} from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrintableIdentity } from "../../../legal-entities/channels/readings/printable-identity.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { LegalEntityNotFoundError } from "../domain/errors/accounting-errors.js";
import { EntityCollectionSettingsMissingError } from "../domain/errors/entity-settings-errors.js";
import { isBatchDepositable } from "../domain/entities/collection-batch-depositability.js";
import {
  CollectionBatchReader,
  type StoredBatchFile,
  type StoredBatchRejection,
  type StoredBatchView,
} from "../domain/ports/collection-batch.reader.js";
import type { BatchCsvLine } from "../domain/services/collection-batch-csv.js";
import { depositDeadlineOf } from "../domain/services/collection-calendar.js";
import { periodLabelOf } from "../domain/services/invoicing-closures.js";
import type { LotPayerRef } from "../domain/services/lot-payer-modes.js";
import { bankRejectionFromRow } from "./collection-batch-row.mapper.js";

/**
 * Lecture des lots — jamais le fichier dans la liste, il est lourd. Le SIREN
 * du créancier se lit au canal de la société (`PrintableIdentity`).
 */
@Injectable()
export class PrismaCollectionBatchReader extends CollectionBatchReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identities: PrintableIdentity,
  ) {
    super();
  }

  async list(legalEntityId: string): Promise<readonly StoredBatchView[]> {
    const rows = await this.prisma.collectionBatch.findMany({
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
            debtorCompanyId: true,
            statement: { select: { id: true } },
            invoices: {
              select: { invoice: { select: { id: true, number: true, payerCompanyId: true } } },
            },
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
    });
    // Le cut-off ACTUEL de l'entité, le même pour tous ses lots.
    const cutoff = await this.prisma.entityCollectionSettings.findUnique({
      where: { legalEntityId },
      select: { depositCutoffBusinessDays: true, depositCutoffTime: true },
    });
    if (cutoff === null && rows.length > 0) {
      throw new EntityCollectionSettingsMissingError(legalEntityId);
    }
    return rows.map((row) => ({
      id: row.id,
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
              payerCompanyId: link.invoice.payerCompanyId,
              invoiceId: link.invoice.id,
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
          .map((link) => link.invoice.number)
          .sort((left, right) => left.localeCompare(right)),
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
        company: { select: { raisonSociale: true } },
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
            companyName: order.company?.raisonSociale ?? "",
            placedAt: order.createdAt.toISOString(),
            amountCents: row.amountCents,
            reason: row.exclusionReason,
          },
        ];
      })
      .sort((left, right) => left.placedAt.localeCompare(right.placedAt));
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
      orderNumbers: line.orders
        .flatMap((order) => numberOf.get(order.orderId) ?? [])
        .sort((left, right) => left.localeCompare(right)),
    }));
  }
}

/** Le rejet tel que l'écran le lit. */
function storedRejection(
  at: Date | null,
  byStaffId: string | null,
  reason: string | null,
): StoredBatchRejection | null {
  const stamp = bankRejectionFromRow(at, byStaffId, reason);
  return stamp === null
    ? null
    : { at: stamp.at.toISOString(), reason: stamp.reason, byStaffId: stamp.staffId };
}

/** L'avis d'une ligne, tel que l'écran le lit. */

function lineNotice(
  notices: readonly {
    readonly lineRank: number | null;
    readonly kind: CollectionLineNoticeView["kind"];
    readonly status: CollectionLineNoticeView["status"];
    readonly recipientEmail: string | null;
    readonly sentAt: Date | null;
    readonly failure: string | null;
  }[],
  rank: number,
): CollectionLineNoticeView | null {
  const notice = notices.find((candidate) => candidate.lineRank === rank);
  if (notice === undefined) {
    return null;
  }
  return {
    kind: notice.kind,
    status: notice.status,
    recipientEmail: notice.recipientEmail,
    sentAt: notice.sentAt?.toISOString() ?? null,
    failure: notice.failure,
  };
}

/**
 * L'échéance figée du lot, et la date limite de dépôt au cut-off ACTUEL de
 * l'entité. Un lot d'avant le 2026-10-08 n'a pas d'échéance figée : `null`
 * pour les deux, jamais une valeur recalculée (son XML fait foi).
 */
function batchCalendar(
  column: Date | null,
  cutoff: {
    readonly depositCutoffBusinessDays: number | null;
    readonly depositCutoffTime: string | null;
  } | null,
): Pick<CollectionBatchView, "requestedCollectionDay" | "depositDeadline"> {
  if (column === null || cutoff === null) {
    return { requestedCollectionDay: null, depositDeadline: null };
  }
  const day = column.toISOString().slice(0, 10);
  const { depositCutoffBusinessDays: businessDaysBefore, depositCutoffTime: time } = cutoff;
  return {
    requestedCollectionDay: day,
    depositDeadline:
      businessDaysBefore === null || time === null
        ? null
        : depositDeadlineOf(day, { businessDaysBefore, time }),
  };
}
