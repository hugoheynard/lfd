import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { dayOf } from "../../purchase-order/infrastructure/purchase-order.mapper.js";
import type { SupplierReturnStatus } from "../domain/entities/supplier-return-state.js";
import {
  SupplierReturnReader,
  type SupplierReturnSummary,
  type SupplierReturnView,
} from "../domain/ports/supplier-return.reader.js";

const SUMMARY_SELECT = {
  id: true,
  reference: true,
  supplierId: true,
  supplier: { select: { name: true } },
  orderId: true,
  order: { select: { reference: true } },
  status: true,
  outcome: true,
  draftedAt: true,
  shippedAt: true,
  settledAt: true,
  // Aucune valeur n'est lue : cette lecture est sous le droit des achats (§ 2).
  lines: {
    select: {
      position: true,
      itemRef: true,
      pieces: true,
      reason: true,
      locationId: true,
      locationName: true,
      binId: true,
      binCode: true,
    },
    orderBy: { position: "asc" },
  },
} satisfies Prisma.FolieShopSupplierReturnSelect;

type SummaryRow = Prisma.FolieShopSupplierReturnGetPayload<{ select: typeof SUMMARY_SELECT }>;

/** Adaptateur Prisma de la lecture des retours. */
@Injectable()
export class PrismaSupplierReturnReader extends SupplierReturnReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(status: SupplierReturnStatus): Promise<readonly SupplierReturnSummary[]> {
    const rows = await this.prisma.folieShopSupplierReturn.findMany({
      where: { status },
      select: SUMMARY_SELECT,
      orderBy: [{ draftedAt: "desc" }, { id: "desc" }],
    });
    return rows.map(toSummary);
  }

  async one(id: string): Promise<SupplierReturnView | null> {
    const row = await this.prisma.folieShopSupplierReturn.findUnique({
      where: { id },
      select: {
        ...SUMMARY_SELECT,
        cancelledAt: true,
        refusalReason: true,
        credit: { select: { number: true, issuedOn: true } },
      },
    });
    if (row === null) {
      return null;
    }
    const { credit, cancelledAt, refusalReason } = row;
    return {
      ...toSummary(row),
      cancelledAt,
      refusalReason,
      credit: credit === null ? null : { ...credit, issuedOn: dayOf(credit.issuedOn) },
      lines: row.lines.map(({ itemRef, ...line }) => ({ ...line, sku: itemRef })),
    };
  }
}

function toSummary(row: SummaryRow): SupplierReturnSummary {
  return {
    id: row.id,
    reference: row.reference,
    supplierId: row.supplierId,
    supplierName: row.supplier.name,
    orderId: row.orderId,
    orderReference: row.order?.reference ?? null,
    status: row.status,
    outcome: row.outcome,
    draftedAt: row.draftedAt,
    shippedAt: row.shippedAt,
    settledAt: row.settledAt,
    pieces: row.lines.reduce((sum, line) => sum + line.pieces, 0),
  };
}
