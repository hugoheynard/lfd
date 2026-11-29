import type { Prisma } from "../../../platform/database/client/client.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import type { DepartingQuantity } from "../../orders/domain/entities/shortfall-decision.js";

/** La colonne `departing` d'une correction n'a pas la forme que l'adaptateur écrit. */
export class CorrectedDepartingUnreadableError extends TechnicalError {
  constructor(orderId: string) {
    super(
      "delivery_notes.correction.unreadable",
      `Le livré corrigé de la commande ${orderId} est illisible : il a été écrit hors de l'application. ` +
        "Son bon de livraison n'a pas été réécrit ; signalez-le à l'équipe technique.",
    );
  }
}

/** Relit `[{ sku, quantity }]`. @throws {CorrectedDepartingUnreadableError} */
export function correctedDepartingOf(
  orderId: string,
  value: Prisma.JsonValue,
): readonly DepartingQuantity[] {
  if (!Array.isArray(value)) {
    throw new CorrectedDepartingUnreadableError(orderId);
  }
  return value.map((entry) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      throw new CorrectedDepartingUnreadableError(orderId);
    }
    const { sku, quantity } = entry;
    if (typeof sku !== "string" || typeof quantity !== "number" || !Number.isInteger(quantity)) {
      throw new CorrectedDepartingUnreadableError(orderId);
    }
    return { sku, quantity };
  });
}

/** `[{ sku, quantity }]`, tel que la colonne le garde. */
export function departingColumnOf(departing: readonly DepartingQuantity[]): Prisma.InputJsonValue {
  return departing.map(({ sku, quantity }) => ({ sku, quantity }));
}
