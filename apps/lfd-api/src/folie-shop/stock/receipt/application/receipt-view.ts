import type { SetAsideScan } from "../domain/entities/receipt-scan.js";
import {
  countedLines,
  countsWithoutLine,
  missingRates,
  piecesOf,
  type ReceiptSnapshot,
  type ReceiptStatus,
} from "../domain/entities/receipt-state.js";

export interface ReceiptLineView {
  readonly id: string;
  readonly orderItemId: string;
  readonly orderReference: string;
  readonly supplierName: string;
  readonly sku: string;
  readonly expected: number;
  readonly good: number;
  readonly damaged: number;
  /** Compté moins attendu : négatif, il manque des pièces. */
  readonly gap: number;
  /** Le conteneur ne l'annonçait pas : l'équipe l'a rattachée à cette commande. */
  readonly attached: boolean;
}

/** Des pièces que le conteneur n'annonçait pas et qu'aucune commande ne porte. */
export interface UnexpectedItemView {
  readonly sku: string;
  readonly good: number;
  readonly damaged: number;
  /** `false` : à rattacher ou à déclarer avant de valider. */
  readonly offOrder: boolean;
}

/** La réception telle que le dépôt la lit : des pièces, aucun montant ni taux. */
export interface ReceiptView {
  readonly id: string;
  readonly shipmentId: string;
  readonly shipmentReference: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly status: ReceiptStatus;
  readonly openedAt: Date;
  readonly validatedAt: Date | null;
  readonly lines: readonly ReceiptLineView[];
  readonly unexpected: readonly UnexpectedItemView[];
  readonly setAside: readonly SetAsideScan[];
  /** Les devises dont il manque le taux pour valider. */
  readonly missingRates: readonly string[];
}

export function receiptView(state: ReceiptSnapshot): ReceiptView {
  return {
    id: state.id,
    shipmentId: state.shipmentId,
    shipmentReference: state.shipmentReference,
    warehouseId: state.warehouseId,
    binId: state.binId,
    status: state.status,
    openedAt: state.openedAt,
    validatedAt: state.validatedAt,
    lines: countedLines(state).map((line) => ({
      id: line.id,
      orderItemId: line.orderItemId,
      orderReference: line.orderReference,
      supplierName: line.supplierName,
      sku: line.sku,
      expected: line.expected,
      good: line.good,
      damaged: line.damaged,
      gap: piecesOf(line) - line.expected,
      attached: line.attached,
    })),
    unexpected: countsWithoutLine(state)
      .map(({ sku, good, damaged, offOrder }) => ({ sku, good, damaged, offOrder }))
      .sort((a, b) => a.sku.localeCompare(b.sku)),
    setAside: state.setAside,
    missingRates: missingRates(state),
  };
}
