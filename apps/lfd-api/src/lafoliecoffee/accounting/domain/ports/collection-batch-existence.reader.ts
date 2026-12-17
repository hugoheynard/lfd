/**
 * **Ce lot existe-t-il ?** À part de `CollectionBatchReader` (ISP) : la liste
 * des retours est vide pour presque tous les lots, et relire le fichier XML
 * d'un lot pour prouver qu'il existe se paierait à chaque affichage.
 */
export abstract class CollectionBatchExistenceReader {
  abstract exists(batchId: string): Promise<boolean>;
}
