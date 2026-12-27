import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  type ExpectedOrder,
  ExpectedOrders,
  type ExpectedOrderState,
} from "../../channels/commerce/expected-orders.js";
import type { PlannedColumnStatus } from "../../planned/domain/entities/planned-column.js";
import type { OccurrenceState } from "../domain/entities/occurrence.js";

const PENDING_OCCURRENCES = ["planned", "refused", "missed"] satisfies OccurrenceState[];
const PENDING_COLUMNS = ["draft", "refused", "missed"] satisfies PlannedColumnStatus[];

/** `refused` et `missed` se disent tels quels ; tout le reste est à venir. */
function stateOf(state: string): ExpectedOrderState {
  return state === "refused" || state === "missed" ? state : "expected";
}

/** `ExpectedOrders` : les échéances des paniers actifs, et les colonnes du planificateur. */
@Injectable()
export class PrismaExpectedOrders extends ExpectedOrders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async forDay(day: string): Promise<readonly ExpectedOrder[]> {
    const serviceDay = new Date(`${day}T00:00:00.000Z`);
    const [occurrences, columns] = await Promise.all([
      this.prisma.occurrence.findMany({
        where: {
          serviceDay,
          state: { in: PENDING_OCCURRENCES },
          basket: { status: "active", companyId: { not: null } },
        },
        select: { state: true, reason: true, basket: { select: { companyId: true } } },
      }),
      this.prisma.plannedColumn.findMany({
        where: { serviceDay, status: { in: PENDING_COLUMNS } },
        select: { companyId: true, status: true, refusalReason: true, windowEnd: true },
      }),
    ]);
    return [
      ...occurrences.flatMap((row): ExpectedOrder[] =>
        row.basket.companyId === null
          ? []
          : [
              {
                companyId: row.basket.companyId,
                source: "basket",
                state: stateOf(row.state),
                reason: row.reason,
              },
            ],
      ),
      ...columns.map((row): ExpectedOrder => ({
        companyId: row.companyId,
        source: "planner",
        // Sans heure, il n'y a pas d'acheminement non plus : les deux vont ensemble.
        state:
          row.status === "draft" && row.windowEnd === null ? "incomplete" : stateOf(row.status),
        reason: row.refusalReason,
      })),
    ];
  }
}
