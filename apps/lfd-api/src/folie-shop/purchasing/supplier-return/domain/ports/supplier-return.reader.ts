import type {
  SupplierReturnLine,
  SupplierReturnSnapshot,
  SupplierReturnStatus,
} from "../entities/supplier-return-state.js";

/** Un retour dans la liste ; aucun montant. */
export interface SupplierReturnSummary extends Pick<
  SupplierReturnSnapshot,
  "id" | "reference" | "supplierId" | "orderId" | "status" | "draftedAt" | "shippedAt" | "settledAt"
> {
  readonly supplierName: string;
  readonly orderReference: string | null;
  readonly outcome: "credited" | "refused" | null;
  readonly pieces: number;
}

/** Un retour lu par les achats : ce qui repart, d'où, et comment il s'est soldé. */
export interface SupplierReturnView extends SupplierReturnSummary {
  readonly cancelledAt: Date | null;
  readonly refusalReason: string | null;
  /** Le numéro et le jour de l'avoir ; son montant est sous le droit de la valeur. */
  readonly credit: { readonly number: string; readonly issuedOn: string } | null;
  readonly lines: readonly Omit<SupplierReturnLine, "valueMillicents">[];
}

/**
 * Le port de **lecture** des retours pour les achats (`folie_shop_purchasing`),
 * distinct du dépôt et de la lecture des valeurs (ISP). Il ne verrouille rien.
 */
export abstract class SupplierReturnReader {
  /** Les retours d'un état, le plus récent d'abord. */
  abstract list(status: SupplierReturnStatus): Promise<readonly SupplierReturnSummary[]>;

  abstract one(id: string): Promise<SupplierReturnView | null>;
}
