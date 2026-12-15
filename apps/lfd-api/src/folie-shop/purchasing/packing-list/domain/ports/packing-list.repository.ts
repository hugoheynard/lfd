import type { PackingList } from "../entities/packing-list.js";

/** Le port d'**écriture** d'une liste confirmée. */
export abstract class PackingListRepository {
  /** Range la liste ; celle du même fournisseur dans ce conteneur reste écrite, remplacée à cet instant. */
  abstract replaceWith(list: PackingList): Promise<void>;
}
