/**
 * **Qui paie une commande, nommé** — ce que « À valider » des rattrapages
 * montre de chaque proposition. La comptabilité ne garde que l'identifiant de
 * la commande : c'est le commerce qui sait qui la paie (le payeur copié à la
 * passation, sinon la société qui commande, sinon le particulier), et il le
 * dit sans que la comptabilité lise ses tables.
 *
 * Un port à part d'`OrderNumberReader` (ISP) : le numéro est un nom figé, le
 * payeur se nomme à la lecture — une raison sociale corrigée corrige
 * l'affichage.
 */
export abstract class OrderPayerNameReader {
  /**
   * Pour chaque commande citée, le nom de qui la paie, en une lecture —
   * absente du résultat si la commande n'existe pas ou si aucun nom n'est
   * lisible.
   */
  abstract payerNamesOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>>;

  /**
   * L'enseigne de la société qui paie chaque commande citée, en une lecture —
   * absente quand le payeur n'en a pas (enseigne vide) ou est un particulier.
   */
  abstract payerTradeNamesOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
