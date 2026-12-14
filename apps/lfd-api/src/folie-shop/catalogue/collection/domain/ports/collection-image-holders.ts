/** Une collection qui affiche une image en couverture, nommée pour l'écran de la médiathèque. */
export interface CollectionImageHolder {
  readonly collectionId: string;
  /** Le nom français de la collection ; jamais vide. */
  readonly label: string;
}

/**
 * Le port de **lecture** des collections qui portent une image, au service
 * de la médiathèque (`media/channels/carriers/`). Une collection archivée
 * porte encore sa couverture (elle se restaure avec) ; une supprimée ne
 * compte plus.
 */
export abstract class CollectionImageHolders {
  /** Combien de collections portent chacune de ces URL ; une URL que personne ne porte est absente. */
  abstract usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>>;

  /** Les collections qui portent cette URL, par nom. */
  abstract holdersOf(url: string): Promise<readonly CollectionImageHolder[]>;
}
