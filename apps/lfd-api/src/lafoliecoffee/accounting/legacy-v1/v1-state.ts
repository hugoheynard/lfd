import type {
  InvoiceLineInput,
  InvoiceState,
  InvoiceStateV1,
} from "../domain/entities/invoice.types.js";
import { UnreadableInvoiceError } from "../domain/errors/invoice-errors.js";

/** La pièce, si elle est au corps v1 ; `null` pour une v2. */
export function v1StateOf(state: InvoiceState): InvoiceStateV1 | null {
  return state.bodyVersion === 2 ? null : state;
}

/**
 * Les lignes v1 d'une pièce que l'on sait émise en v1 — l'émission
 * d'aujourd'hui, et ses tests.
 *
 * @throws {UnreadableInvoiceError} la pièce est au corps v2.
 */
export function v1LinesOf(state: InvoiceState): readonly InvoiceLineInput[] {
  const v1 = v1StateOf(state);
  if (v1 === null) {
    throw new UnreadableInvoiceError(state.id, "corps v2 lu comme un corps v1");
  }
  return v1.lines;
}
