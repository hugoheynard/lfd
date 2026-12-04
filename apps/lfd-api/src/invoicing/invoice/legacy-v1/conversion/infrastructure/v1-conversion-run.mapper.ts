import { v1ConversionReportSchema } from "@lfd/contracts";

import {
  type InvoiceV1ConversionRun,
  Prisma,
} from "../../../../../platform/database/client/client.js";
import { TechnicalError } from "../../../../../platform/shared/errors/app-error.js";
import type { V1ConversionRunSnapshot, V1DryRun } from "../domain/v1-conversion-run.js";

/** L'identifiant de la ligne unique (CHECK `invoice_v1_conversion_run_single`). */
export const RUN_ID = "v1";

/** Le rapport gardé ne passe plus le schéma : rien n'est affiché plutôt qu'un rapport deviné. */
export class UnreadableV1DryRunError extends TechnicalError {
  constructor(readonly reason: string) {
    super(
      "accounting.invoice.v1_dry_run_unreadable",
      `Le rapport du dernier essai à sec est illisible (${reason}) : relancer l'essai. Si cela se répète, prévenir l'équipe technique.`,
    );
  }
}

/** La ligne → l'état ; absente, fermée et sans essai. */
export function toRunSnapshot(row: InvoiceV1ConversionRun | null): V1ConversionRunSnapshot {
  if (row === null) {
    return { openedUntil: null, openedBy: null, dryRun: null };
  }
  return { openedUntil: row.openedUntil, openedBy: row.openedBy, dryRun: dryRunOf(row) };
}

function dryRunOf(row: InvoiceV1ConversionRun): V1DryRun | null {
  if (row.dryRunAt === null || row.dryRunPieces === null || row.dryRunDurationMs === null) {
    return null;
  }
  const report = v1ConversionReportSchema.safeParse(row.dryRunReport);
  if (!report.success) {
    throw new UnreadableV1DryRunError(report.error.message);
  }
  return {
    at: row.dryRunAt,
    report: report.data,
    clean: row.dryRunClean,
    pieces: row.dryRunPieces,
    durationMs: row.dryRunDurationMs,
  };
}

/** L'état → les colonnes de la ligne. */
export function runColumns(snapshot: V1ConversionRunSnapshot) {
  const { dryRun } = snapshot;
  return {
    openedUntil: snapshot.openedUntil,
    openedBy: snapshot.openedBy,
    dryRunAt: dryRun?.at ?? null,
    dryRunReport: dryRun === null ? Prisma.DbNull : dryRun.report.map((row) => ({ ...row })),
    dryRunClean: dryRun?.clean ?? false,
    dryRunPieces: dryRun?.pieces ?? null,
    dryRunDurationMs: dryRun?.durationMs ?? null,
  };
}
