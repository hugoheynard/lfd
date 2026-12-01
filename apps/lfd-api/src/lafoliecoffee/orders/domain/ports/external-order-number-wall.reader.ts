/**
 * **Le mur du client qui corrige la référence d'une commande** (§ 3) : un
 * membre de la société qui l'a passée — rattachement propre accepté, ou
 * héritage d'un principal sur la commande d'un de ses sites, par la règle
 * partagée du rôle (`readCompanyStanding`). Une commande personnelle n'a pas
 * de référence : elle est hors du mur. Port de lecture étroit (ISP).
 */
export abstract class ExternalOrderNumberWallReader {
  /**
   * La société de la commande, si la personne l'atteint ; `null` : commande
   * inconnue, personnelle, ou hors de son mur — le geste répond `404`.
   */
  abstract companyReachedBy(userId: string, orderId: string): Promise<string | null>;
}
