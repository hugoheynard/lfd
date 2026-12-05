/**
 * Port **StampFeed** — les estampilles **poussées** par la base (`LISTEN`).
 *
 * Déclaré seulement : aucun adaptateur ne l'implémente et personne ne
 * l'injecte. L'invalidation poussée est un lot à part, conditionnel
 * (`documentation/caching-usage/plan-l-estampille-generique.md`, § 12) ;
 * d'ici là, chaque requête relit ses estampilles par {@link StampSource}.
 */
export abstract class StampFeed {
  /**
   * La dernière estampille reçue pour `subject`, ou `null` quand l'écoute
   * n'est pas prouvée saine : la brique revient alors à la relecture.
   */
  abstract latest(subject: string): string | null;
}
