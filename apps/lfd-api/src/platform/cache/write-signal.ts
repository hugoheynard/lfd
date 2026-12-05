/**
 * Port **WriteSignal** — « une écriture est passée dans cette requête ».
 *
 * Une requête voit sa propre écriture (règle 3 du plan
 * `documentation/caching-usage/plan-l-estampille-generique.md`, § 2) : dès
 * qu'elle écrit, les estampilles qu'elle gardait sont oubliées et relues. Ce
 * n'est pas l'écrivain qui le dit — il l'oublierait — mais l'outil qui exécute
 * toute requête en base, derrière ce port.
 *
 * Le port rend un **numéro** plutôt qu'un événement : la brique note le
 * numéro au moment où elle lit une estampille, et la relit dès qu'il a bougé.
 * Rien à désabonner, rien qui survive à la requête.
 */
export abstract class WriteSignal {
  /**
   * Le nombre d'écritures vues dans la requête courante, ou `null` hors d'une
   * requête (cron, abonné durable, rappel d'après validation) : là, rien ne
   * se garde d'un appel à l'autre (règle 3 bis).
   */
  abstract writesInRequest(): number | null;
}
