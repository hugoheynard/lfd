import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { ReplenishmentRule } from "../domain/entities/replenishment-rule.js";
import {
  ReplenishmentRuleReader,
  type ReplenishmentRuleView,
} from "../domain/ports/replenishment-rule.reader.js";
import { ReplenishmentRuleRepository } from "../domain/ports/replenishment-rule.repository.js";

/** Une requête par lot, en lecture comme en écriture. */
@Injectable()
export class PrismaReplenishmentRuleRepository extends ReplenishmentRuleRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async loadMany(
    locationId: string,
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, ReplenishmentRule>> {
    const rows = await this.prisma.folieShopStockReplenishmentRule.findMany({
      where: { locationId, itemRef: { in: [...skus] } },
    });
    return new Map(
      rows.map(({ itemRef, ...row }) => [
        itemRef,
        ReplenishmentRule.rehydrate({ ...row, sku: itemRef }),
      ]),
    );
  }

  /** Dans l'ordre des SKU : deux poses croisées ne s'interbloquent pas. */
  async saveMany(rules: readonly ReplenishmentRule[]): Promise<void> {
    const rows = rules
      .map((rule) => rule.toPersistence())
      .sort((a, b) => compareCodes(a.sku, b.sku) || compareCodes(a.locationId, b.locationId));
    await this.prisma.$executeRaw`
      INSERT INTO "folie_shop"."stock_replenishment_rule"
        ("location_id", "item_ref", "minimum", "target", "withdrawn_at")
      SELECT * FROM unnest(
        ${rows.map((row) => row.locationId)}::text[], ${rows.map((row) => row.sku)}::text[],
        ${rows.map((row) => row.minimum)}::int[], ${rows.map((row) => row.target)}::int[],
        ${rows.map((row) => row.withdrawnAt)}::timestamptz[])
      ON CONFLICT ("location_id", "item_ref") DO UPDATE
        SET "minimum" = EXCLUDED."minimum", "target" = EXCLUDED."target",
            "withdrawn_at" = EXCLUDED."withdrawn_at"`;
  }
}

@Injectable()
export class PrismaReplenishmentRuleReader extends ReplenishmentRuleReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async at(locationId: string): Promise<readonly ReplenishmentRuleView[]> {
    const rows = await this.prisma.folieShopStockReplenishmentRule.findMany({
      where: { locationId, withdrawnAt: null },
      orderBy: { itemRef: "asc" },
    });
    return rows.map(({ itemRef, minimum, target }) => ({
      ...{ locationId, minimum, target },
      sku: itemRef,
    }));
  }
}
