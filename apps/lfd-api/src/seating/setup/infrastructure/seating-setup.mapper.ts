import type { SeatingSetup as SetupRow } from "../../../platform/database/client/client.js";
import { readTables, writeTables } from "../../shared/infrastructure/table-rows.js";
import type { SetupSnapshot } from "../domain/entities/seating-setup.js";

export function toSetupSnapshot(row: SetupRow): SetupSnapshot {
  const { id, roomId, name, archivedAt, version } = row;
  const tables = readTables(row.tables, "seating.setup.tables");
  return { id, roomId, name, tables, archivedAt, version };
}

/** Les colonnes qu'un geste réécrit ; l'identité et l'espace ne changent jamais. */
export function toSetupColumns({ name, tables, archivedAt, version }: SetupSnapshot) {
  return { name, tables: writeTables(tables), archivedAt, version };
}
