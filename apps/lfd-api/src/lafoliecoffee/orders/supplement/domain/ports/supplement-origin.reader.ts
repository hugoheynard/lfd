import type {
  CartAdjustment,
  DeliveryVatMode,
  OrderFulfillment as AgreedFulfillment,
  OrderStatus,
  SettlementRegime,
} from "@lfd/contracts";

import type {
  OrderFulfillmentInput,
  OrderPrincipal,
  OrderSalesTerms,
} from "../../../domain/entities/order-shapes.js";
import type { ReplayableOrder } from "../../../domain/services/basket-discount-replay.js";
import type { BudgetCommitment } from "../../../domain/value-objects/budget-commitment.js";
import type { ExternalOrderNumber } from "../../../domain/value-objects/external-order-number.js";
import type { PromotionBuyerKind } from "../../../../promotions/domain/promotion-targeting.js";
import type { OrderBuyerKind } from "../../../domain/value-objects/order-buyer-kind.js";
import type { OrderOfferReason } from "../../../domain/value-objects/order-offer.js";
import type { OrderLineSnapshot } from "../../../domain/value-objects/order-line.js";
import type { OrderSupply } from "../../../domain/value-objects/order-supply.js";

/**
 * **La commande d'origine d'un complément, telle que le geste la juge et la
 * recopie** (`le-pointage-et-les-rattrapages.md`) : son état, sa remise,
 * son solde, son identité figée à la passation, et de quoi rejouer son prix.
 */
export interface SupplementOriginRecord {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
  readonly supply: OrderSupply;
  readonly regime: SettlementRegime;
  /** `orders.created_at` : l'instant de la passation, celui du prix du complément. */
  readonly placedAt: Date;
  readonly handedOverAt: Date | null;
  /** `AAAA-MM-JJ`, ou `null` sans remise. */
  readonly receivedOn: string | null;
  /** Le solde est posé (`billable_total_cents`). */
  readonly billableSettled: boolean;
  /** `AAAA-MM-JJ`, ou `null` sans solde. */
  readonly settledOn: string | null;
  readonly companyId: string | null;
  readonly billedCompanyId: string | null;
  readonly principal: OrderPrincipal | null;
  readonly placedByUserId: string;
  readonly buyerKind: OrderBuyerKind;
  /** Le public des promotions de l'origine (`promotionBuyerKindOf`) : le complément le chiffre avec. */
  readonly promotionBuyerKind: PromotionBuyerKind;
  readonly fulfillment: OrderFulfillmentInput;
  readonly agreed: AgreedFulfillment;
  /** La journée, `@db.Date` à minuit UTC ; `null` sans journée. */
  readonly requestedDeliveryDate: Date | null;
  /** `null` : une commande d'avant les CGV figées. */
  readonly salesTerms: OrderSalesTerms | null;
  readonly budgetCommitment: BudgetCommitment | null;
  /** La référence de commande du client, `null` sans référence. */
  readonly externalOrderNumber: ExternalOrderNumber | null;
  /** La commande dont la facture à part la porte ; absente : la facture habituelle. */
  readonly separateInvoiceOrderId?: string;
  /** `null` : une commande d'avant le mode figé. */
  readonly deliveryVatMode: DeliveryVatMode | null;
  /** Le barème de livraison figé, sa zone étant `fulfillment.deliveryZoneId`. */
  readonly deliveryFeeAdjustment: CartAdjustment | null;
  readonly freeDeliveryThresholdCents: number | null;
  /** Ses lignes figées, prix compris. */
  readonly lines: readonly OrderLineSnapshot[];
  /** Ses remises de panier, telles qu'une recomposition les rejoue. */
  readonly discounts: ReplayableOrder;
  /** Le motif de son offre, si elle est offerte ou interne ; absent sinon. */
  readonly offer?: OrderOfferReason;
  /** L'offre de son cadeau, sous l'une ou l'autre forme ; absente sans cadeau. */
  readonly giftOfferId?: string;
}

/**
 * Port de **lecture** de l'origine d'un complément. Sans verrou, ou sous celui
 * que l'appelant a posé sur la ligne `orders` : la même lecture, et c'est elle
 * qui rend le jugement sous verrou autoritaire.
 */
export abstract class SupplementOriginReader {
  /** `null` : aucune commande sous cet identifiant. */
  abstract originOf(orderId: string): Promise<SupplementOriginRecord | null>;
}
