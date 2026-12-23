import {
  BusinessError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../../platform/shared/errors/app-error.js";
import { money } from "../../../../orders/domain/services/order-sheet-pdf-format.js";

/** La commande n'a pas de vente : le message dit pourquoi, et que faire. */
export class RetailReceiptWithoutSaleError extends ResourceNotFoundError {
  constructor(orderNumber: string, why: string) {
    super(
      "accounting.retail_receipt.no_sale",
      `Pas de reçu pour la commande ${orderNumber} : sa vente n'est pas enregistrée. ${why}`,
    );
  }
}

/** Le détail des articles ne fait pas la vente : aucun papier plutôt qu'un papier faux. */
export class RetailReceiptMismatchError extends BusinessError {
  constructor(orderNumber: string, detailCents: number, saleCents: number) {
    super(
      "accounting.retail_receipt.mismatch",
      `Le reçu de la commande ${orderNumber} ne peut pas être établi : ses articles, remises et port font ${money(detailCents)}, la vente enregistrée ${money(saleCents)}. Signaler la commande à notre équipe.`,
    );
  }
}

/** Une ligne ou une remise sans montant TTC figé : le reçu ne le reconstitue pas. */
export class RetailReceiptWithoutTtcError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.retail_receipt.no_ttc_detail",
      `Le reçu de la commande ${orderNumber} ne peut pas être établi : un de ses articles ou de ses montants n'a pas de prix TTC enregistré. Signaler la commande à notre équipe.`,
    );
  }
}

/** La vente désigne une société que le registre ne connaît pas : une donnée abîmée. */
export class RetailReceiptSellerUnknownError extends TechnicalError {
  constructor(readonly legalEntityId: string) {
    super(
      "accounting.retail_receipt.seller_unknown",
      `La société « ${legalEntityId} » qui porte la vente est introuvable : le reçu n'a pas de vendeur. Le signaler à l'équipe technique.`,
    );
  }
}
