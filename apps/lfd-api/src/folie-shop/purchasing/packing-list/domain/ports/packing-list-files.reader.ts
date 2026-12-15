/** Où dort le fichier d'origine d'une liste, et sous quel nom il est arrivé. */
export interface PackingListFileRecord {
  readonly fileName: string;
  readonly storageKey: string;
}

/** Le port de lecture du fichier d'origine, remplacés compris : il reste avec le conteneur. */
export abstract class PackingListFilesReader {
  abstract one(shipmentId: string, packingListId: string): Promise<PackingListFileRecord | null>;
}
