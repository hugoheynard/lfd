/**
 * Port **StampSource** — « où en sont ces sujets ? », lu en base.
 *
 * L'estampille vit en base parce que c'est le seul endroit qui voit toutes
 * les écritures, SQL brut et migrations comprises (plan
 * `documentation/caching-usage/plan-l-estampille-generique.md`, § 6). Le port
 * lit **plusieurs** sujets en une requête : une requête qui sert deux caches
 * ne paie qu'une lecture.
 *
 * La valeur est rendue en texte : un `bigint` Postgres dépasse ce qu'un
 * `number` garde exactement, et la brique ne fait que la comparer et la
 * mettre dans une clé.
 */
export abstract class StampSource {
  /**
   * Les estampilles des sujets demandés. Un sujet absent de la réponse n'a
   * pas de ligne en base : il n'est attaché à aucune table, ou la ligne a été
   * vidée — rien ne peut alors être gardé sous lui.
   */
  abstract read(subjects: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
