import type { SupplierCreditSnapshot } from "../value-objects/supplier-credit.js";

/** L'état d'un retour (`plan-stock.md`, § 4.8) : des valeurs écrites. */
export const SUPPLIER_RETURN_STATUSES = ["draft", "shipped", "settled", "cancelled"] as const;
export type SupplierReturnStatus = (typeof SUPPLIER_RETURN_STATUSES)[number];

/** Pourquoi des pièces repartent : un défaut, une erreur de taille ou de couleur, un surplus. */
export const SUPPLIER_RETURN_REASONS = ["defect", "wrong_item", "surplus"] as const;
export type SupplierReturnReason = (typeof SUPPLIER_RETURN_REASONS)[number];

export const RETURN_STATUS_WORDS: Readonly<Record<SupplierReturnStatus, string>> = {
  draft: "en brouillon",
  shipped: "expédié",
  settled: "soldé",
  cancelled: "abandonné",
};

/** D'où partent des pièces ; le nom et le code sont ceux du moment où on l'a écrit. */
export interface ReturnPlace {
  readonly locationId: string;
  readonly locationName: string;
  readonly binId: string;
  readonly binCode: string;
}

/** Ce qui désigne une ligne : un article, à une adresse. */
export interface ReturnLineKey {
  readonly sku: string;
  readonly locationId: string;
  readonly binId: string;
}

export interface SupplierReturnLine extends ReturnLineKey, ReturnPlace {
  /** L'ordre d'ajout, à partir de 1. */
  readonly position: number;
  readonly pieces: number;
  readonly reason: SupplierReturnReason;
  /** La valeur sortie du stock, figée à l'expédition ; `null` avant. */
  readonly valueMillicents: bigint | null;
}

/** Comment le retour s'est soldé. */
export type ReturnSettled =
  | { readonly outcome: "credited"; readonly credit: SupplierCreditSnapshot }
  | { readonly outcome: "refused"; readonly refusalReason: string };

export interface SupplierReturnSnapshot {
  readonly id: string;
  readonly reference: string;
  readonly supplierId: string;
  /** La commande d'origine ; `null` : on ne la connaît pas. */
  readonly orderId: string | null;
  readonly status: SupplierReturnStatus;
  readonly draftedAt: Date;
  readonly shippedAt: Date | null;
  readonly settledAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly settlement: ReturnSettled | null;
  readonly lines: readonly SupplierReturnLine[];
}
