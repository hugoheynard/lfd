import type { ShopCartPayload } from "@lfd/contracts";

/** Au plus autant de paniers par lecture : un écran de suivi, pas un export. */
export const OPEN_COMPANY_CARTS_LIMIT = 200;

/** Un panier en cours d'une société, tel que le panier le rend. */
export interface OpenCompanyCart {
  readonly cartId: string;
  /** Qui le compose — identifiant opaque d'une personne du commerce. */
  readonly userId: string;
  /** Pour quelle société — jamais `null` ici : le perso n'est pas servi. */
  readonly companyId: string;
  readonly lines: ShopCartPayload["lines"];
  readonly savedAt: Date;
}

/**
 * **« Les paniers en cours des sociétés »** — la lecture que le panier publie
 * pour le commerce, déclarée et implémentée par lui.
 *
 * Le back-office montre ce que les clients pros composent sans l'avoir encore
 * commandé. Le panier seul sait qu'un panier perso a une société vide et que
 * ses lignes vivent dans un `jsonb` : le commerce demande, il ne lit pas la
 * table.
 */
export abstract class OpenCompanyCarts {
  /**
   * Les paniers rattachés à une société et portant au moins une ligne, du plus
   * récemment enregistré au plus ancien, au plus {@link OPEN_COMPANY_CARTS_LIMIT}.
   * Un panier dont le contenu ne se relit plus est écarté, jamais une erreur.
   */
  abstract list(): Promise<readonly OpenCompanyCart[]>;
}
