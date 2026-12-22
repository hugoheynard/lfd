import type { UnrecordedRetailSaleReason } from "@lfd/backoffice-contracts";

import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * **Une vente qui ne peut pas s'enregistrer** : rangée avec sa raison, jamais
 * perdue. Le message est lu par la comptabilité, à côté de « Réessayer » : il
 * dit ce qui bloque et le geste de sortie.
 */
export abstract class RetailSaleRefusedError extends BusinessError {
  protected constructor(
    readonly reason: UnrecordedRetailSaleReason,
    message: string,
  ) {
    super(`accounting.retail_sale.${reason}`, message);
  }
}

export class NoRetailSaleIssuerError extends RetailSaleRefusedError {
  constructor(orderNumber: string) {
    super(
      "no_issuer",
      `Aucune société n'est en service pour enregistrer la vente ${orderNumber}. En déclarer une dans Comptabilité › Entités juridiques, puis réessayer.`,
    );
  }
}

export class SeveralRetailSaleIssuersError extends RetailSaleRefusedError {
  constructor(orderNumber: string, count: number) {
    super(
      "several_issuers",
      `${String(count)} sociétés sont en service : rien ne dit laquelle a vendu la commande ${orderNumber}. Archiver celle qui ne vend plus, ou signaler le cas à l'équipe technique.`,
    );
  }
}

export class RetailSalesNotStartedError extends RetailSaleRefusedError {
  constructor(orderNumber: string, entityName: string) {
    super(
      "no_start_date",
      `La vente ${orderNumber} a été soldée avant que ${entityName} ait sa date de départ. Une fois la date posée, cliquer sur « Réessayer ».`,
    );
  }
}

export class RetailSaleRefundPendingError extends RetailSaleRefusedError {
  constructor(orderNumber: string) {
    super(
      "refund_pending",
      `Un remboursement de la commande ${orderNumber} est en cours ou arrêté. S'il est en cours, la vente s'enregistrera seule à son arrivée ; s'il est arrêté, le relancer ou le régler autrement depuis la fiche commande.`,
    );
  }
}

/**
 * Trop encaissé, le remboursement est peut-être déjà demandé — le reste d'un
 * départ incomplet part de lui-même : le message le dit d'abord, pour que
 * personne ne rende deux fois.
 */
export class RetailSaleMoneyMismatchError extends RetailSaleRefusedError {
  constructor(orderNumber: string, receivedCents: number, dueCents: number) {
    super(
      "money_mismatch",
      `La commande ${orderNumber} a encaissé ${euros(receivedCents)} pour ${euros(dueCents)} livrés. ${
        receivedCents > dueCents
          ? "Si un remboursement est déjà demandé sur la fiche commande, la vente s'enregistrera seule à son arrivée. Sinon, rendre la différence depuis cette fiche, puis réessayer."
          : "Vérifier ses paiements et ses remboursements sur la fiche commande, puis réessayer."
      }`,
    );
  }
}

export class RetailSaleWithoutRateDetailError extends RetailSaleRefusedError {
  constructor(orderNumber: string) {
    super(
      "no_rate_detail",
      `La commande ${orderNumber} ou l'un de ses bons de livraison ne porte pas ses montants par taux de TVA : la vente ne se reconstitue pas. La signaler à l'équipe technique, et la passer à la main avec le cabinet.`,
    );
  }
}

export class RetailSaleTotalMismatchError extends RetailSaleRefusedError {
  constructor(orderNumber: string, detailCents: number, billableCents: number) {
    super(
      "total_mismatch",
      `Les montants par taux de la commande ${orderNumber} font ${euros(detailCents)}, son solde ${euros(billableCents)}. La signaler à l'équipe technique avant de réessayer.`,
    );
  }
}

export class RetailSaleVatMismatchError extends RetailSaleRefusedError {
  constructor(orderNumber: string, rate: number) {
    super(
      "vat_mismatch",
      `La TVA à ${String(rate).replace(".", ",")} % de la commande ${orderNumber} n'est pas celle de son solde. La signaler à l'équipe technique avant de réessayer.`,
    );
  }
}

export class RetailSaleWithoutPaymentAccountError extends RetailSaleRefusedError {
  constructor(orderNumber: string) {
    super(
      "no_payment_account",
      `Aucun paiement réussi ne dit sur quel compte la commande ${orderNumber} a été encaissée. Vérifier son paiement sur la fiche commande, puis réessayer.`,
    );
  }
}

export class RefundExceedsRetailSaleError extends RetailSaleRefusedError {
  constructor(orderNumber: string, refundCents: number, leftCents: number) {
    super(
      "refund_exceeds_sale",
      `Un remboursement de ${euros(refundCents)} dépasse ce qui reste de la vente ${orderNumber} (${euros(leftCents)}). Vérifier les remboursements sur la fiche commande et le corriger avec le cabinet.`,
    );
  }
}

/** Des montants par taux qui ne tiennent pas entre eux : une donnée abîmée. */
export class InvalidRetailSaleAmountsError extends DomainError {
  constructor(rate: number) {
    super(
      "accounting.retail_sale.invalid_amounts",
      `Les montants au taux de ${String(rate).replace(".", ",")} % ne s'additionnent pas, sont négatifs, ou le taux est en double. Signaler la commande à l'équipe technique.`,
    );
  }
}

/** La commande n'existe pas : un identifiant faux, jamais un cas métier. */
export class RetailSaleOrderNotFoundError extends ResourceNotFoundError {
  constructor(readonly orderId: string) {
    super(
      "accounting.retail_sale.order_not_found",
      `Aucune commande « ${orderId} » : recharger la page et reprendre la vente depuis la liste.`,
    );
  }
}

/** Un remboursement dont le paiement n'est pas parmi ceux de la commande. */
export class RefundPaymentUnknownError extends TechnicalError {
  constructor(readonly refundId: string) {
    super(
      "accounting.retail_sale.refund_payment_unknown",
      `Le paiement du remboursement ${refundId} ne se retrouve pas sur la commande : le mouvement de la vente n'est pas écrit. Le signaler à l'équipe technique.`,
    );
  }
}

/** Une ligne enregistrée qui ne se relit pas : écrite hors de l'application. */
export class RetailSaleUnreadableError extends TechnicalError {
  constructor(readonly saleId: string) {
    super(
      "accounting.retail_sale.unreadable",
      `La vente ${saleId} ne se relit pas : une de ses colonnes a une forme inconnue. Le signaler à l'équipe technique.`,
    );
  }
}

const CENTS_PER_EURO = 100;

function euros(cents: number): string {
  return `${(cents / CENTS_PER_EURO).toFixed(2).replace(".", ",")} €`;
}
