import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { IsoDate } from "../../basket/domain/value-objects/iso-date.js";
import {
  type UnroutedMissedColumn,
  UnroutedMissedColumns,
} from "../../channels/commerce/unrouted-missed-columns.js";
import type { PlannedColumnStatus } from "../domain/entities/planned-column.js";
import { NO_ROUTING_CAUSE } from "../domain/value-objects/planned-column-cause.js";
import { plannedColumnFromRow, type PlannedColumnRow } from "./planned-column-row.mapper.js";

/** Le statut d'une colonne manquée, tel qu'il est écrit. */
const MISSED: PlannedColumnStatus = "missed";

/**
 * `UnroutedMissedColumns` sur `recurring.planned_columns` : une requête, le
 * filtre entier dans le `where` (manquée, cause `no_routing`, sans commande,
 * jour à venir). Les lignes revalident par l'agrégat, comme à toute relecture.
 */
@Injectable()
export class PrismaUnroutedMissedColumns extends UnroutedMissedColumns {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async upcoming(from: string, limit: number): Promise<readonly UnroutedMissedColumn[]> {
    const rows = await this.prisma.plannedColumn.findMany({
      where: unrouted(from),
      orderBy: [{ serviceDay: "asc" }, { id: "asc" }],
      take: limit,
    });
    return rows.map(toColumn);
  }

  async one(columnId: string, from: string): Promise<UnroutedMissedColumn | null> {
    const row = await this.prisma.plannedColumn.findFirst({
      where: { id: columnId, ...unrouted(from) },
    });
    return row === null ? null : toColumn(row);
  }
}

function unrouted(from: string) {
  return {
    status: MISSED,
    refusalCause: NO_ROUTING_CAUSE,
    orderId: null,
    serviceDay: { gte: IsoDate.fromString(from).toUtcDate() },
  };
}

function toColumn(row: PlannedColumnRow): UnroutedMissedColumn {
  const snapshot = plannedColumnFromRow(row).snapshot();
  return {
    columnId: snapshot.id,
    companyId: snapshot.companyId,
    buyerUserId: snapshot.buyerUserId,
    serviceDay: snapshot.serviceDay.value,
    lines: snapshot.lines.map((line) => ({ sku: line.sku, quantity: line.quantity })),
  };
}
