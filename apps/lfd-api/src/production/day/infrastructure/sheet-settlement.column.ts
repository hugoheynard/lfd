import { Prisma } from "../../../platform/database/client/client.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import {
  SHEET_SETTLEMENT_KINDS,
  type SheetSettlement,
  type SheetSettlementKind,
} from "../../channels/commerce/day-orders.reader.js";

/**
 * Le règlement figé est illisible : la base a été modifiée hors du code, car
 * le CHECK `production_order_sheet_settlement_shape` tient la forme.
 */
export class StoredSheetSettlementUnreadableError extends TechnicalError {
  constructor() {
    super(
      "production.sheet_settlement_unreadable",
      "Le règlement figé d'une commande au plan du fournil est illisible. La base a été " +
        "modifiée hors du code : vérifiez le règlement dans la commande avant le retrait, " +
        "et prévenez l'équipe technique.",
    );
  }
}

/** Le règlement → la colonne `production_order.sheet_settlement`. */
export function sheetSettlementColumnOf(
  settlement: SheetSettlement | null,
): Prisma.InputJsonObject | typeof Prisma.DbNull {
  return settlement === null ? Prisma.DbNull : { kind: settlement.kind, label: settlement.label };
}

/**
 * Lit `production_order.sheet_settlement`. `null` reste `null` (rien à dire,
 * ou commande figée avant la colonne) ; une autre forme se refuse plutôt que
 * d'imprimer un règlement deviné au comptoir.
 *
 * @throws {StoredSheetSettlementUnreadableError} forme hors du contrat.
 */
export function storedSheetSettlementOf(value: unknown): SheetSettlement | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new StoredSheetSettlementUnreadableError();
  }
  const kind: unknown = "kind" in value ? value.kind : undefined;
  const label: unknown = "label" in value ? value.label : undefined;
  if (!isSettlementKind(kind) || typeof label !== "string") {
    throw new StoredSheetSettlementUnreadableError();
  }
  return { kind, label };
}

function isSettlementKind(value: unknown): value is SheetSettlementKind {
  return SHEET_SETTLEMENT_KINDS.some((kind) => kind === value);
}
