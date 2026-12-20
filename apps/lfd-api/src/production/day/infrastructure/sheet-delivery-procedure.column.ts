import { Prisma } from "../../../platform/database/client/client.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import type { SheetProcedureStep } from "../../channels/commerce/day-orders.reader.js";

/**
 * La procédure figée est illisible : la base a été modifiée hors du code — le
 * CHECK `production_order_sheet_delivery_procedure_shape` tient le tableau,
 * l'écriture tient les étapes.
 */
export class StoredSheetDeliveryProcedureUnreadableError extends TechnicalError {
  constructor() {
    super(
      "production.sheet_delivery_procedure_unreadable",
      "La procédure de livraison figée d'une commande au plan du fournil est illisible. La " +
        "base a été modifiée hors du code : lisez la procédure sur l'adresse du client avant " +
        "la tournée, et prévenez l'équipe technique.",
    );
  }
}

/** La procédure → la colonne `production_order.sheet_delivery_procedure`. */
export function sheetDeliveryProcedureColumnOf(
  procedure: readonly SheetProcedureStep[] | null,
): Prisma.InputJsonArray | typeof Prisma.DbNull {
  return procedure === null
    ? Prisma.DbNull
    : procedure.map((step) => ({ title: step.title, body: step.body }));
}

/**
 * Lit `production_order.sheet_delivery_procedure`. `null` (commande figée
 * avant la colonne) se relit sans étape ; une autre forme se refuse plutôt
 * que d'imprimer au livreur une consigne devinée.
 *
 * @throws {StoredSheetDeliveryProcedureUnreadableError} forme hors du contrat.
 */
export function storedSheetDeliveryProcedureOf(value: unknown): readonly SheetProcedureStep[] {
  if (value === null || value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new StoredSheetDeliveryProcedureUnreadableError();
  }
  return value.map(stepOf);
}

function stepOf(value: unknown): SheetProcedureStep {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new StoredSheetDeliveryProcedureUnreadableError();
  }
  const title: unknown = "title" in value ? value.title : undefined;
  const body: unknown = "body" in value ? value.body : undefined;
  if (typeof title !== "string" || typeof body !== "string") {
    throw new StoredSheetDeliveryProcedureUnreadableError();
  }
  return { title, body };
}
