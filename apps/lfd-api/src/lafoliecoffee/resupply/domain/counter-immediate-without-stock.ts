/**
 * Port de **lecture** : une commande sur stock à ce point passe-t-elle sans vérifier le stock reçu ? Deux réglages distincts, un par porte.
 * Celui de l'équipe vaut pour le comptoir et pour la commande sur stock du commercial (décidé
 * par Hugo le 2026-12-13), lu par la passation, l'estimation et la révision.
 * Celui de la vente en ligne ne vaut que pour les particuliers (décidé par Hugo
 * le 2026-12-26) : un pro en ligne est toujours jugé sur le reste.
 */
export abstract class CounterImmediateWithoutStock {
  /** Le réglage du point, ou `IMMEDIATE_WITHOUT_STOCK_BY_DEFAULT` s'il n'a jamais été réglé. */
  abstract allowsAt(siteId: string): Promise<boolean>;

  /** Le réglage de la vente en ligne aux particuliers, fermé tant qu'il n'est pas posé. */
  abstract allowsPublicOnlineAt(siteId: string): Promise<boolean>;
}
