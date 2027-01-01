import type { Invoice } from "../../../../invoicing/channels/body/index.js";

/**
 * Port de LECTURE des pièces qu'une société cliente voit dans « Mes
 * factures » : celles dont elle est l'acheteur, **et** celles dont tous les
 * bons sont les siens. Un site lit ainsi la facture carte de sa propre
 * commande, émise à sa maison mère ; il ne lit pas la facture groupée, qui
 * porte aussi les commandes de ses frères. Le mur est dans la requête, pas
 * dans l'appelant.
 */
export abstract class CompanyInvoicesReader {
  /**
   * Les pièces visibles, les plus récentes d'abord (numéro décroissant). Avec
   * `onlyIds`, celles d'entre elles seulement — le zip d'une sélection (P2) lit
   * le mur ET la sélection en une seule lecture.
   */
  abstract visibleTo(companyId: string, onlyIds?: readonly string[]): Promise<readonly Invoice[]>;

  /** La pièce si elle est visible par cette société, sinon `null` (absente ou d'un autre). */
  abstract oneVisibleTo(invoiceId: string, companyId: string): Promise<Invoice | null>;
}
