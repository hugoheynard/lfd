import type { SupplierPack } from "../entities/supplier-pack.js";

/** Le port d'**écriture** du carton : il rend l'agrégat, contenu compris, et le reprend en entier. */
export abstract class SupplierPackRepository {
  abstract load(id: string): Promise<SupplierPack | null>;

  /** Le contenu ne s'écrit qu'à la déclaration ; ensuite, seul le statut change. */
  abstract save(pack: SupplierPack): Promise<void>;
}
