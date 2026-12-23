import {
  UNRECORDED_RETAIL_SALE_REASONS,
  type UnrecordedRetailSaleReason,
  type UnrecordedRetailSaleView,
} from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { RetailSalesStateReader } from "../domain/ports/retail-sales-state.reader.js";
import { dayColumn, dayOfColumn } from "./retail-sale.mapper.js";

/** La raison que la date de départ, une fois posée, suffit à lever. */
const NO_START_DATE: UnrecordedRetailSaleReason = "no_start_date";

@Injectable()
export class PrismaRetailSalesStateReader extends RetailSalesStateReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async startsOn(): Promise<ReadonlyMap<string, string>> {
    const rows = await this.prisma.retailSalesStart.findMany({
      where: { startsOn: { not: null } },
      select: { legalEntityId: true, startsOn: true },
    });
    return new Map(
      rows.flatMap((row) =>
        row.startsOn === null ? [] : [[row.legalEntityId, dayOfColumn(row.startsOn)] as const],
      ),
    );
  }

  async entitiesWithSales(): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.retailSale.groupBy({ by: ["legalEntityId"] });
    return new Set(rows.map((row) => row.legalEntityId));
  }

  async entitiesWithLedgerExport(): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.ledgerExport.groupBy({ by: ["legalEntityId"] });
    return new Set(rows.map((row) => row.legalEntityId));
  }

  async unrecorded(
    startsOn: ReadonlyMap<string, string>,
  ): Promise<readonly UnrecordedRetailSaleView[]> {
    const started = [...startsOn.keys()];
    const rows = await this.prisma.unrecordedRetailSale.findMany({
      where: {
        closedAt: null,
        OR: [
          ...[...startsOn].map(([legalEntityId, day]) => ({
            legalEntityId,
            placedOn: { gte: dayColumn(day) },
          })),
          { legalEntityId: { notIn: started }, reason: { not: NO_START_DATE } },
          { legalEntityId: null },
        ],
      },
      orderBy: [{ reportedAt: "desc" }, { orderNumber: "desc" }],
    });
    return rows.map((row) => ({
      orderId: row.orderId,
      orderNumber: row.orderNumber,
      reason: reasonOf(row.reason),
      message: row.message,
      reportedAt: row.reportedAt.toISOString(),
    }));
  }
}

function reasonOf(value: string): UnrecordedRetailSaleReason {
  const reason = UNRECORDED_RETAIL_SALE_REASONS.find((known) => known === value);
  if (reason === undefined) {
    throw new CorruptedRecordError("unrecorded_retail_sale.reason");
  }
  return reason;
}
