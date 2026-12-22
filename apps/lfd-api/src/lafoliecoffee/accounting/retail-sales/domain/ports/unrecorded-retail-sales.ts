import type { UnrecordedRetailSaleReason } from "@lfd/backoffice-contracts";

/** Une commande dont la vente reste à reprendre. */
export interface UnrecordedRetailSale {
  readonly orderId: string;
  readonly orderNumber: string;
  /** `null` : aucune société ne pouvait la porter. */
  readonly legalEntityId: string | null;
  /** Le jour de passation, `AAAA-MM-JJ` : la date de départ le juge. */
  readonly placedOn: string;
  readonly reason: UnrecordedRetailSaleReason;
  readonly message: string;
}

/**
 * La file des ventes non enregistrées. Une ligne par commande : elle se
 * referme quand la vente s'enregistre, ou n'a plus lieu d'être ; elle ne
 * s'efface pas.
 */
export abstract class UnrecordedRetailSales {
  /** Rend `false` quand le même refus était déjà ouvert : rien n'a changé. */
  abstract report(sale: UnrecordedRetailSale, at: Date): Promise<boolean>;
  /** Sans effet si rien n'est ouvert. */
  abstract close(orderId: string, at: Date): Promise<void>;
}
