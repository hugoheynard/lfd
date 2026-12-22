import {
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/** La commande à facturer n'existe pas (lot E5a) — un identifiant faux, jamais un cas métier. */
export class OrderToInvoiceNotFoundError extends ResourceNotFoundError {
  constructor(readonly orderId: string) {
    super(
      "accounting.card_invoice.order_not_found",
      `Aucune commande « ${orderId} » à facturer : vérifier le lien suivi depuis l'écran.`,
    );
  }
}

/**
 * Une facture carte préparée sans solde posé (plan E9, lot F, § 3.3) : le
 * verdict rend `awaiting_settlement` avant toute préparation. Un défaut de
 * code, jamais rangé en `blocked` : il remonte et se relance.
 */
export class UnsettledCardInvoicePreparationError extends TechnicalError {
  constructor(readonly orderNumber: string) {
    super(
      "accounting.card_invoice.unsettled_preparation",
      `La facture carte du bon ${orderNumber} a été préparée sans solde posé : le verdict aurait ` +
        "dû l'attendre. Rien n'a été émis ; le signaler à l'équipe technique.",
    );
  }
}

/**
 * Le remboursement d'une commande portée par une facture regroupée, dont la
 * commande ne se relit plus (§ 8.2) : sa part ne peut pas se calculer. Un
 * défaut de données, jamais un cas métier : il remonte, et le remboursement
 * reste à rapprocher.
 */
export class GroupedRefundOrderMissingError extends TechnicalError {
  constructor(
    readonly orderId: string,
    readonly invoiceNumber: string,
  ) {
    super(
      "accounting.card_invoice.grouped_refund_order_missing",
      `La commande ${orderId} de la facture regroupée ${invoiceNumber} ne se relit plus : la part ` +
        "à créditer de son remboursement ne peut pas se calculer. Aucun avoir émis ; le signaler " +
        "à l'équipe technique.",
    );
  }
}
