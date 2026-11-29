/**
 * **Les commandes dont l'arrêt est resté ouvert**, publiées par la livraison
 * pour le taux de commandes sans rattrapage
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 23, « Où »). Déclaré ET implémenté par la livraison, lu par la
 * comptabilité du commerce : une commande servie qui garde un arrêt ouvert
 * n'est pas passée par le flux, même remise au comptoir.
 *
 * Le critère est celui de la liste des arrêts ouverts (`OpenStopsReader`),
 * écrit une seule fois par la livraison : arrêt de commande ni retiré ni
 * clos, tournée PARTIE, et rentrée — ou d'un jour antérieur à aujourd'hui
 * (Paris). Seuls les identifiants sortent, sans doublon : un arrêt ouvert est
 * une anomalie, et leur nombre reste celui des arrêts à constater.
 */
export abstract class OpenStopOrdersReader {
  /** Les commandes des arrêts ouverts dont le jour de tournée tombe dans `[from, to[` (`AAAA-MM-JJ`). */
  abstract orderIdsServedBetween(from: string, to: string): Promise<readonly string[]>;
}
