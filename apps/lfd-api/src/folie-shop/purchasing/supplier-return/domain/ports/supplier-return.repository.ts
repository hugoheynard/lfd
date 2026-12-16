import type { SupplierReturn } from "../entities/supplier-return.js";

/** Le port d'**écriture** du retour : il rend l'agrégat, avoir compris, et le reprend en entier. */
export abstract class SupplierReturnRepository {
  /** Verrouille le retour jusqu'à la fin de l'unité de travail : il part et se solde une seule fois. */
  abstract load(id: string): Promise<SupplierReturn | null>;

  /** @throws {CreditNumberTakenError} la base refuse un numéro d'avoir déjà saisi pour ce fournisseur. */
  abstract save(supplierReturn: SupplierReturn): Promise<void>;
}
