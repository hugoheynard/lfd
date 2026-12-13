import {
  Prisma,
  type FolieShopSize as SizeRow,
  type FolieShopSizeChart as SizeChartRow,
} from "../../../../../platform/database/client/client.js";
import {
  CorruptedRecordError,
  isJsonRecord,
} from "../../../../../platform/database/json-columns.js";
import {
  localizedColumn,
  readLocalizedColumn,
} from "../../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES, type LocalizedText } from "../../../shared/domain/localized-text.js";
import { SizeChart } from "../domain/entities/size-chart.js";
import type {
  MeasurementSnapshot,
  SizeChartSnapshot,
  SizeSnapshot,
} from "../domain/entities/size-chart-snapshot.js";
import type { SizeChartView } from "../domain/ports/size-chart.reader.js";

/** Une ligne de grille avec ses tailles, dans l'ordre. */
export type SizeChartWithSizes = SizeChartRow & { readonly sizes: readonly SizeRow[] };

/** Ce que l'adaptateur demande pour relire une grille entière. */
export const WITH_SIZES = { sizes: { orderBy: { position: "asc" } } } as const;

/**
 * Ligne → agrégat. Les value objects revalident : une ligne corrigée à la
 * main en SQL est refusée à la relecture plutôt que promenée dans le domaine.
 */
export function toDomain(row: SizeChartWithSizes): SizeChart {
  return SizeChart.rehydrate(toSnapshot(row));
}

/** Ligne → vue de l'écran, sans passer par l'agrégat (une lecture n'a pas d'invariant à tenir). */
export function toView(row: SizeChartWithSizes): SizeChartView {
  const snapshot = toSnapshot(row);
  if (snapshot.status === "deleted") {
    throw new CorruptedRecordError("folie_shop.size_chart.status");
  }
  return { ...snapshot, status: snapshot.status, sizes: snapshot.sizes };
}

function toSnapshot(row: SizeChartWithSizes): SizeChartSnapshot {
  return {
    id: row.id,
    name: localized(row.name, "folie_shop.size_chart.name"),
    status: row.status,
    sizes: [...row.sizes].sort((a, b) => a.position - b.position).map(sizeOf),
  };
}

function sizeOf(row: SizeRow): SizeSnapshot {
  return {
    id: row.id,
    code: row.code,
    label: row.label === null ? null : localized(row.label, "folie_shop.size.label"),
    retired: row.retired,
    measurements: measurementsOf(row.measurements),
  };
}

function measurementsOf(value: unknown): readonly MeasurementSnapshot[] {
  if (!Array.isArray(value)) {
    throw new CorruptedRecordError("folie_shop.size.measurements");
  }
  return value.map((entry: unknown) => {
    if (!isJsonRecord(entry)) {
      throw new CorruptedRecordError("folie_shop.size.measurements");
    }
    const { minMm, maxMm } = entry;
    if (typeof minMm !== "number" || typeof maxMm !== "number") {
      throw new CorruptedRecordError("folie_shop.size.measurements");
    }
    return { name: localized(entry["name"], "folie_shop.size.measurements"), minMm, maxMm };
  });
}

function localized(value: unknown, field: string): LocalizedText {
  return readLocalizedColumn(FOLIE_SHOP_LANGUAGES, value, field);
}

/** Agrégat → colonnes de la grille. */
export function chartColumns(snapshot: SizeChartSnapshot): {
  readonly name: Prisma.InputJsonValue;
  readonly status: SizeChartSnapshot["status"];
} {
  return { name: localizedColumn(FOLIE_SHOP_LANGUAGES, snapshot.name), status: snapshot.status };
}

/** Les colonnes d'une taille, telles que `save` les écrit. */
export interface SizeColumns {
  readonly code: string;
  readonly label: Prisma.InputJsonValue | typeof Prisma.DbNull;
  readonly position: number;
  readonly retired: boolean;
  readonly measurements: Prisma.InputJsonValue;
}

/** Agrégat → colonnes d'une taille ; sa position est son rang. */
export function sizeColumns(size: SizeSnapshot, position: number): SizeColumns {
  return {
    code: size.code,
    label: size.label === null ? Prisma.DbNull : localizedColumn(FOLIE_SHOP_LANGUAGES, size.label),
    position,
    retired: size.retired,
    measurements: size.measurements.map((m) => ({
      name: localizedColumn(FOLIE_SHOP_LANGUAGES, m.name),
      minMm: m.minMm,
      maxMm: m.maxMm,
    })),
  };
}
