import type { OrderFulfillment as AgreedFulfillment } from "@lfd/contracts";

import type { BudgetCommitment } from "../value-objects/budget-commitment.js";
import type { ExternalOrderNumber } from "../value-objects/external-order-number.js";
import type { OrderGiftLine } from "../value-objects/gift-line.js";
import type { OrderOfferReason } from "../value-objects/order-offer.js";
import type { PromotionBuyerKind } from "../../../promotions/domain/promotion-targeting.js";
import type { OrderBuyerKind } from "../value-objects/order-buyer-kind.js";
import type { OrderPricingRequest, PricedDraftInput } from "./order-priced-draft.js";
import type { OrderFulfillmentInput, OrderPrincipal, OrderSalesTerms } from "./order-shapes.js";

/**
 * **Ce qu'un complément recopie de sa commande d'origine**
 * (`le-pointage-et-les-rattrapages.md`, « L'entrée est recopiée de
 * l'origine, jamais relue au présent ») : qui commande et qui paie, par où
 * c'est parti, pour quel jour, sous quelles CGV, l'engagement budgétaire, la
 * facture à part et la référence de commande du client. Le même payeur, le
 * même engagement et la même facture à part mettent le complément sur la même facture que son origine ; la même
 * référence le range sous le même bon du client.
 */
export interface SupplementOrigin {
  readonly companyId: string;
  /** Le payeur copié à la passation de l'origine : jamais résolu de nouveau. */
  readonly billedCompanyId: string;
  readonly principal: OrderPrincipal | null;
  readonly placedByUserId: string;
  readonly buyerKind: OrderBuyerKind;
  /** Le public des promotions de l'origine (`promotionBuyerKindOf`), recopié. */
  readonly promotionBuyerKind: PromotionBuyerKind;
  readonly fulfillment: OrderFulfillmentInput;
  readonly agreed: AgreedFulfillment;
  /** La journée de l'origine, `@db.Date` à minuit UTC. */
  readonly requestedDeliveryDate: Date;
  readonly salesTerms: OrderSalesTerms;
  readonly budgetCommitment: BudgetCommitment | null;
  /** Reprise telle quelle, sans rejuger le réglage (§ 2). */
  readonly externalOrderNumber: ExternalOrderNumber | null;
  /**
   * La commande dont la facture à part porte l'origine : le complément la
   * partage. Absente : la facture habituelle.
   */
  readonly separateInvoiceOrderId?: string;
  /**
   * Le motif de l'offre de l'origine — offerte ou interne —, absent pour une
   * origine au compte. Présent, le complément est offert comme elle
   * (`Order.offeredSupplement`) : même nature, même texte, même choix de
   * prévenir.
   */
  readonly offer?: OrderOfferReason;
  /**
   * L'offre du cadeau de l'origine, sous l'une ou l'autre forme ; absente sans cadeau.
   * Le remplaçant d'une pièce offerte s'écrit sous elle.
   */
  readonly giftOfferId?: string;
}

/** Ce que le complément tient de son geste : qui l'a constaté, et le panier chiffré. */
export interface SupplementDraftInput {
  /** La fiche de qui a constaté — l'auteur de la proposition. */
  readonly placedByStaffId: string;
  /** Le panier chargé au jour de la passation de l'origine (`PricingContext.loadAsPlacedOn`). */
  readonly pricing: OrderPricingRequest;
  /**
   * Ce qui remplace des pièces offertes : le cadeau du complément, sans prix. Il ne
   * prend pas de place à l'offre. Absent : tout se facture.
   */
  readonly gift?: OrderGiftLine;
}

/**
 * L'entrée de la composition d'un complément : l'identité de l'origine,
 * recopiée, et le panier du geste. Aucune langue (une saisie de l'équipe n'en
 * porte pas), aucun bon de fidélité, aucune version de catalogue, aucune note.
 */
export function supplementDraftOf(
  input: SupplementDraftInput,
  origin: SupplementOrigin,
): PricedDraftInput {
  return {
    companyId: origin.companyId,
    billedCompanyId: origin.billedCompanyId,
    principal: origin.principal,
    placedByUserId: origin.placedByUserId,
    placedByStaffId: input.placedByStaffId,
    buyerKind: origin.buyerKind,
    // Le public de l'origine, écrit seulement s'il n'est pas sa porte : une
    // commande qui n'en a pas établi garde la colonne nulle.
    ...(origin.promotionBuyerKind === origin.buyerKind
      ? {}
      : { promotionBuyerKind: origin.promotionBuyerKind }),
    fulfillment: origin.fulfillment,
    agreed: origin.agreed,
    requestedDeliveryDate: origin.requestedDeliveryDate,
    note: "",
    catalogVersionId: null,
    voucher: null,
    salesTerms: origin.salesTerms,
    locale: null,
    pricing: input.pricing,
    gift: input.gift ?? null,
  };
}
