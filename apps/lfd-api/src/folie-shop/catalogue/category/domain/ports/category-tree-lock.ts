/**
 * Le verrou de **la forme de l'arbre** des catégories. Tout geste qui la
 * change ou s'appuie sur elle (déclarer, déplacer, archiver, restaurer,
 * supprimer) le prend EN PREMIER dans sa transaction, avant de lire la lignée,
 * les contenus ou le parent.
 *
 * Sans lui, deux déplacements croisés (A sous B, B sous A) vérifient chacun
 * l'arbre d'avant l'autre et passent tous deux : l'arbre boucle, et toute
 * lecture remontant la lignée tombe en erreur. De même, archiver un parent
 * pendant qu'on range un enfant sous lui laisserait un enfant actif sous un
 * parent archivé. L'agrégat ne voit pas ses voisins : c'est l'ordre des
 * transactions qui rend ses faits vrais au moment d'écrire.
 *
 * Un seul verrou pour tout l'arbre : les gestes sont rares et courts, et un
 * verrou par branche ne fermerait pas la course entre deux branches qu'un
 * déplacement relie.
 */
export abstract class CategoryTreeLock {
  /** Attend le verrou ; il se libère à la fin de la transaction en cours. */
  abstract acquire(): Promise<void>;
}
