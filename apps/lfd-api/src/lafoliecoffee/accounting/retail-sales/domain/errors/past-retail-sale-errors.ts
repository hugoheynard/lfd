import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";
import { money } from "../../../../orders/domain/services/order-sheet-pdf-format.js";

/**
 * Les refus d'« Enregistrer la vente passée », lus par la comptabilité sur la
 * fiche commande. Aucun ne va dans la file des ventes à reprendre : une commande
 * d'avant la date de départ n'est pas attendue par l'enregistrement automatique,
 * donc rien ne s'y arrangera seul.
 */

/** La commande a déjà sa vente. */
export class PastRetailSaleAlreadyRecordedError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.past_retail_sale.already_recorded",
      `La vente de la commande ${orderNumber} est déjà enregistrée : son reçu se télécharge depuis cette fiche. Il n'y a rien à refaire.`,
    );
  }
}

/** La première vente fige la date de départ : elle doit être posée avant. */
export class PastRetailSaleWithoutStartDateError extends BusinessError {
  constructor(orderNumber: string, entityName: string) {
    super(
      "accounting.past_retail_sale.no_start_date",
      `La vente de la commande ${orderNumber} ne peut pas encore être enregistrée : ${entityName} n'a pas de date de départ des ventes aux particuliers, et la première vente la fige. La poser dans Finance › Récap des factures, puis recommencer.`,
    );
  }
}

/** D'après la date de départ : c'est l'enregistrement automatique qui la prend. */
export class PastRetailSaleAfterStartError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.past_retail_sale.after_start",
      `La commande ${orderNumber} a été passée depuis la date de départ : sa vente s'enregistre seule, une fois la commande payée et remise. Si elle manque, la reprendre avec « Réessayer », dans « Ventes aux particuliers » (Finance › Récap des factures).`,
    );
  }
}

/** La commande d'un professionnel a sa facture, pas une vente. */
export class PastRetailSaleForProOrderError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.past_retail_sale.pro_order",
      `La commande ${orderNumber} n'est pas celle d'un particulier : elle se facture par son propre chemin. La lire dans « Facture et avoirs », sur cette fiche.`,
    );
  }
}

export class PastRetailSaleCancelledError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.past_retail_sale.cancelled",
      `La commande ${orderNumber} est annulée : il n'y a pas de vente à enregistrer.`,
    );
  }
}

/** Réglée à la caisse, par une application, ou offerte : jamais encaissée par notre carte. */
export class PastRetailSaleNotPaidOnlineError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.past_retail_sale.not_paid_online",
      `La commande ${orderNumber} n'a pas été payée par carte en ligne. Réglée ailleurs, elle y est déjà comptée ; offerte, elle n'est pas une vente. Rien à enregistrer ici.`,
    );
  }
}

export class PastRetailSaleUnpaidError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.past_retail_sale.unpaid",
      `La commande ${orderNumber} n'est pas payée : la vente s'enregistre une fois le paiement par carte reçu. Vérifier son paiement sur la fiche commande.`,
    );
  }
}

export class PastRetailSaleUnsettledError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.past_retail_sale.unsettled",
      `La commande ${orderNumber} n'est pas soldée : enregistrer d'abord son retrait ou sa livraison, puis recommencer.`,
    );
  }
}

export class PastRetailSaleNothingDeliveredError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.past_retail_sale.nothing_delivered",
      `Rien n'a été livré de la commande ${orderNumber} : il n'y a pas de vente à enregistrer.`,
    );
  }
}

export class PastRetailSaleFullyRefundedError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.past_retail_sale.fully_refunded",
      `La commande ${orderNumber} est remboursée en totalité : il n'y a pas de vente à enregistrer.`,
    );
  }
}

/** Aucun fait ne reprendra cette commande : le message le dit, il ne promet pas d'attendre. */
export class PastRetailSaleRefundPendingError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.past_retail_sale.refund_pending",
      `Un remboursement de la commande ${orderNumber} est en cours ou arrêté. L'attendre, le relancer ou le régler autrement depuis la fiche commande, puis recommencer : cette vente ne s'enregistrera pas seule.`,
    );
  }
}

export class PastRetailSaleMoneyMismatchError extends BusinessError {
  constructor(orderNumber: string, receivedCents: number, dueCents: number) {
    super(
      "accounting.past_retail_sale.money_mismatch",
      `La commande ${orderNumber} a encaissé ${money(receivedCents)} pour ${money(dueCents)} livrés. Vérifier ses paiements et ses remboursements sur la fiche commande, rendre la différence s'il y en a une, puis recommencer : cette vente ne s'enregistrera pas seule.`,
    );
  }
}

/** Le HT et la TVA de chaque taux ne se retrouvent pas exactement : on ne devine pas. */
export class PastRetailSaleNotDeducibleError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.past_retail_sale.not_deducible",
      `La commande ${orderNumber} n'a pas gardé ses montants par taux de TVA, et ses articles, remises et port ne les redonnent pas au centime. La vente n'est pas enregistrée : la passer à la main avec le cabinet.`,
    );
  }
}
