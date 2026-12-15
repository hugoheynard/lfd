import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { StockValue } from "../domain/entities/stock-value.js";
import { StockValues } from "../domain/ports/stock-values.js";

interface ValueRow {
  readonly item_ref: string;
  readonly quantity: number;
  readonly value_millicents: bigint;
  readonly last_average_millicents: bigint | null;
}

/**
 * Adaptateur Prisma de la valeur des articles. Prisma n'a pas de
 * `SELECT … FOR UPDATE` : la ligne se crée vide si elle manque, puis se
 * verrouille, une par une, dans l'ordre reçu.
 */
@Injectable()
export class PrismaStockValues extends StockValues {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lockMany(itemRefs: readonly string[]): Promise<ReadonlyMap<string, StockValue>> {
    const locked = new Map<string, StockValue>();
    for (const itemRef of itemRefs) {
      await this.prisma.$executeRaw`
        INSERT INTO "folie_shop"."stock_value" ("item_ref", "quantity", "value_millicents")
        VALUES (${itemRef}, 0, 0)
        ON CONFLICT ("item_ref") DO NOTHING`;
      const [row] = await this.prisma.$queryRaw<ValueRow[]>`
        SELECT "item_ref", "quantity", "value_millicents", "last_average_millicents"
        FROM "folie_shop"."stock_value"
        WHERE "item_ref" = ${itemRef}
        FOR UPDATE`;
      locked.set(itemRef, row === undefined ? StockValue.empty(itemRef) : toDomain(row));
    }
    return locked;
  }

  async save(values: readonly StockValue[]): Promise<void> {
    for (const value of values) {
      const snapshot = value.toPersistence();
      await this.prisma.folieShopStockValue.update({
        where: { itemRef: snapshot.itemRef },
        data: {
          quantity: snapshot.quantity,
          valueMillicents: snapshot.valueMillicents,
          lastAverageMillicents: snapshot.lastAverageMillicents,
        },
      });
    }
  }
}

function toDomain(row: ValueRow): StockValue {
  return StockValue.rehydrate({
    itemRef: row.item_ref,
    quantity: row.quantity,
    valueMillicents: row.value_millicents,
    lastAverageMillicents: row.last_average_millicents,
  });
}
