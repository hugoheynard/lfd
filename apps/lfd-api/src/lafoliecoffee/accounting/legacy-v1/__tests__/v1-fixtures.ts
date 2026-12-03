import { issuedInvoice, LINES } from "../../domain/entities/__tests__/invoice-fixtures.js";
import type { InvoiceStateV1 } from "../../domain/entities/invoice.types.js";

/**
 * **Une pièce au corps v1**, telle que l'émission les écrivait avant le corps
 * v2 : la facture de spec, ses lignes dans les mots du commerce (`sku`).
 * L'émission ne fabrique plus de v1 ; une spec du traducteur ou de la
 * conversion part de celle-ci, et `Invoice.restore` la revalide.
 */
export function legacyV1State(
  document: { readonly key: string; readonly sha256: string } | null = null,
): InvoiceStateV1 {
  const { bodyVersion: _version, lines: _lines, ...head } = issuedInvoice().toState();
  return {
    ...head,
    bodyVersion: 1,
    lines: LINES,
    documentKey: document?.key ?? null,
    documentSha256: document?.sha256 ?? null,
  };
}
