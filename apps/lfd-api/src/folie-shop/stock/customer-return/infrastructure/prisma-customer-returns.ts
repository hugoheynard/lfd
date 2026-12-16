import { Injectable } from "@nestjs/common";

import type {
  FolieShopStockCustomerReturn as ReturnRow,
  FolieShopStockCustomerReturnLine as LineRow,
  Prisma,
} from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CustomerReturn } from "../domain/entities/customer-return.js";
import {
  CustomerReturnReader,
  type CustomerReturnDetail,
} from "../domain/ports/customer-return.reader.js";
import { CustomerReturnRepository } from "../domain/ports/customer-return.repository.js";

const PARTS = {
  lines: { orderBy: [{ itemRef: "asc" }, { verdict: "asc" }] },
  warehouse: { select: { id: true, name: true } },
} satisfies Prisma.FolieShopStockCustomerReturnInclude;

@Injectable()
export class PrismaCustomerReturnRepository extends CustomerReturnRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(customerReturn: CustomerReturn): Promise<void> {
    const { lines, ...columns } = customerReturn.toPersistence();
    await this.prisma.folieShopStockCustomerReturn.create({ data: columns });
    await this.prisma.folieShopStockCustomerReturnLine.createMany({
      data: lines.map(({ sku, verdict, quantity, place }) => ({
        ...{ returnId: columns.id, itemRef: sku, verdict, quantity },
        ...{ locationId: place?.locationId ?? null, binId: place?.binId ?? null },
      })),
    });
  }
}

@Injectable()
export class PrismaCustomerReturnReader extends CustomerReturnReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list({
    limit,
    orderLineRef,
  }: {
    readonly limit: number;
    readonly orderLineRef?: string | undefined;
  }): Promise<readonly CustomerReturnDetail[]> {
    const rows = await this.prisma.folieShopStockCustomerReturn.findMany({
      where: orderLineRef === undefined ? {} : { orderLineRef },
      include: PARTS,
      orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
      take: limit,
    });
    return rows.map(detailOf);
  }

  async one(id: string): Promise<CustomerReturnDetail | null> {
    const row = await this.prisma.folieShopStockCustomerReturn.findUnique({
      where: { id },
      include: PARTS,
    });
    return row === null ? null : detailOf(row);
  }
}

function detailOf({
  warehouseId: _warehouseId,
  lines,
  ...row
}: ReturnRow &
  Pick<CustomerReturnDetail, "warehouse"> & {
    readonly lines: readonly LineRow[];
  }): CustomerReturnDetail {
  return {
    ...row,
    lines: lines.map(({ itemRef, verdict, quantity, locationId }) => ({
      ...{ sku: itemRef, verdict, quantity, locationId },
    })),
  };
}
