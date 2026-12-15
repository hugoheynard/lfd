import { floorDecisionSchema } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  OrderLinePriceLimitsReader,
  type OrderLinePriceLimit,
} from "../domain/ports/order-line-price-limits.reader.js";

interface TraceRow {
  readonly pricingSteps: Prisma.JsonValue | null;
  readonly pricingFloor: Prisma.JsonValue | null;
}

/** L'adaptateur de {@link OrderLinePriceLimitsReader} : la trace figée de chaque ligne. */
@Injectable()
export class PrismaOrderLinePriceLimitsReader extends OrderLinePriceLimitsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async limitsOf(orderId: string): Promise<ReadonlyMap<string, OrderLinePriceLimit>> {
    const rows = await this.prisma.orderLine.findMany({
      where: { orderId },
      select: { sku: true, pricingSteps: true, pricingFloor: true },
    });
    return new Map(rows.map((row) => [row.sku, priceLimitOf(row)]));
  }
}

/**
 * Sans trace (`pricing_steps` nul, une commande ancienne), ou sur une limite
 * illisible, la limite est inconnue. Trace présente sans limite : il n'y en
 * avait pas.
 */
export function priceLimitOf({ pricingSteps, pricingFloor }: TraceRow): OrderLinePriceLimit {
  if (pricingSteps === null) {
    return { kind: "unknown" };
  }
  if (pricingFloor === null) {
    return { kind: "known", lowestUnitMillicents: null };
  }
  const decision = floorDecisionSchema.safeParse(pricingFloor);
  return decision.success
    ? { kind: "known", lowestUnitMillicents: decision.data.floorMillicents }
    : { kind: "unknown" };
}
