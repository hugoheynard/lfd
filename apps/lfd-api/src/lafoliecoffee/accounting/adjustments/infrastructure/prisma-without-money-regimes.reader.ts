import type { WithoutMoneyRegime } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { offerMarkOf } from "../../../orders/domain/services/settlement-regime.js";
import { WithoutMoneyRegimesReader } from "../domain/ports/without-money-regimes.reader.js";

/**
 * Une lecture pour la page. La nature de l'offre se lit par `offerMarkOf`,
 * la traduction que le régime de règlement emploie : une commande interne
 * ou offerte n'a pas d'argent, quel que soit le reste.
 */
@Injectable()
export class PrismaWithoutMoneyRegimesReader extends WithoutMoneyRegimesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async regimesAmong(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, WithoutMoneyRegime>> {
    if (orderIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] }, offerNature: { not: null } },
      select: { id: true, offerNature: true },
    });
    return new Map(
      rows.flatMap((row): [string, WithoutMoneyRegime][] => {
        const mark = offerMarkOf(row.offerNature);
        if (mark === false) {
          return [];
        }
        return [[row.id, mark === true ? "offered" : "in_house"]];
      }),
    );
  }
}
