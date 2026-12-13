/**
 * Port de **lecture** : une commande sur stock saisie par l'équipe à ce point
 * passe-t-elle sans vérifier le stock reçu ? Réglé dans Réglages › Comptoir ;
 * vaut pour le comptoir et pour la commande sur stock du commercial (décidé
 * par Hugo le 2026-12-13), lu par la passation, l'estimation et la révision.
 * Une commande en ligne ne le lit jamais.
 */
export abstract class CounterImmediateWithoutStock {
  /** Le réglage du point, ou `IMMEDIATE_WITHOUT_STOCK_BY_DEFAULT` s'il n'a jamais été réglé. */
  abstract allowsAt(siteId: string): Promise<boolean>;
}
