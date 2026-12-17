/** Ce qui montre une affiche. La société sert à décider qui peut en lire le nom. */
export interface PosterCarrier {
  readonly id: string;
  readonly label: string;
  readonly legalEntityId: string;
}

/**
 * 🔴 **La seule lecture du bloc SANS périmètre** (`plan-e1.md`, § 6) : un
 * compte partiel laisserait supprimer l'affiche d'une autre société.
 *
 * Réservée à l'adaptateur de la médiathèque (`posters/media/`), qui masque ce
 * que la personne ne gère pas ; `poster-carriers-callers.spec.ts` le tient.
 */
export abstract class PosterCarriers {
  /** Combien de fiches montrent chaque image, archivées comprises ; absente si aucune. */
  abstract usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>>;

  /** Les thèmes qui montrent cette image, par nom. */
  abstract themesShowing(url: string): Promise<readonly PosterCarrier[]>;
}
