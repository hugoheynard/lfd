import { instantToLocal, type CustomerAudience } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../../platform/time/clock.js";

import { NoCanonicalPriceAtError } from "../../../../pricing/application/pricer.js";
import { CartAdjustments } from "../../../application/services/cart-adjustments.service.js";
import { CustomerAudiences } from "../../../application/services/customer-audiences.service.js";
import { OrderLinePricing } from "../../../application/services/order-line-pricing.service.js";
import {
  loadedOrRefused,
  PricingContext,
  type FrozenDeliveryFee,
  type PricingRequest,
} from "../../../application/services/pricing-context.service.js";
import { DatedPublicPriceUnsupportedError } from "../../../domain/errors/dated-public-price.error.js";
import { OrderDeliveryVatReader } from "../../../domain/ports/order-delivery-vat.reader.js";
import { OrderLineClassificationReader } from "../../../domain/ports/order-line-classification.reader.js";
import { audienceOfSalesTerms } from "../../../domain/services/sales-terms-of.js";
import { placementVatMethodOf } from "../../../domain/value-objects/order-vat-method.js";
import { DeliveredSupplementRefusedError } from "../../domain/errors/delivered-supplement-errors.js";
import type { SupplementOriginRecord } from "../../domain/ports/supplement-origin.reader.js";
import {
  SupplementPricer,
  type SupplementPricing as SupplementPriced,
  type SupplementPricingAsk,
} from "../../domain/ports/supplement-pricer.js";
import { supplementReplayOf } from "../../domain/services/supplement-basis.js";

/**
 * **Le panier d'un complément, chargé comme à la passation de son origine**
 * (`le-pointage-et-les-rattrapages.md`) — la variante datée du chargement
 * (`PricingContext.loadAsPlacedOn`), montée sur les ports mêmes que la
 * composition de la passation. Les options sont celles de l'origine : la
 * route de l'origine avec le port offert (le seuil du franco à 0), son
 * barème et son mode de TVA du port figés, sa clientèle figée par ses CGV,
 * le tarif convenu de son payeur pour sa journée, et ses remises de panier en
 * pourcentage rejouées — aucune promotion jugée à neuf, aucune surtaxe.
 *
 * Deux refus de la porte datée sont traduits en refus du geste, avec une
 * sortie : un client servi au prix public, un article sans trace de prix.
 */
@Injectable()
export class SupplementPricing extends SupplementPricer {
  private readonly context: PricingContext;

  constructor(
    linePricing: OrderLinePricing,
    adjustments: CartAdjustments,
    classifications: OrderLineClassificationReader,
    audiences: CustomerAudiences,
    deliveryVat: OrderDeliveryVatReader,
    private readonly clock: Clock,
  ) {
    super();
    this.context = new PricingContext(
      linePricing,
      adjustments,
      classifications,
      audiences,
      deliveryVat,
    );
  }

  /**
   * @throws {DeliveredSupplementRefusedError} prix public, ou article sans trace à la passation.
   * @throws les autres refus du chargement (article inconnu, réservé, hors carte ou tarif convenu…).
   */
  async price(ask: SupplementPricingAsk): Promise<SupplementPriced> {
    const { origin } = ask;
    try {
      return await this.priceAsOf(ask, origin.placedAt, false);
    } catch (error) {
      if (!(error instanceof NoCanonicalPriceAtError)) {
        throw refusalOf(origin, error);
      }
      if (ask.gestures.size > 0) {
        // Un geste réduit le prix de la commande : sans tarif ce jour-là, il
        // n'y a pas de prix d'origine à réduire (`plan-geste-commercial.md`, § 3).
        throw new DeliveredSupplementRefusedError(origin.orderNumber, {
          kind: "gesture_no_price_on_order_day",
          product: error.sku,
          day: instantToLocal(origin.placedAt).day,
        });
      }
    }
    // Aucun tarif au jour de l'origine pour un article (une variante tarifée
    // depuis) : le complément entier se chiffre au prix d'aujourd'hui, et le
    // dit (décidé par Hugo le 2026-11-30). Un tarif inconnu même aujourd'hui
    // reste le refus nommé.
    try {
      return await this.priceAsOf(ask, this.clock.now(), true);
    } catch (error) {
      throw refusalOf(origin, error);
    }
  }

  private async priceAsOf(
    ask: SupplementPricingAsk,
    placedAt: Date,
    fellBackToToday: boolean,
  ): Promise<SupplementPriced> {
    const loaded = loadedOrRefused(
      await this.context.loadAsPlacedOn(requestOf(ask), {
        placedAt,
        tierQuantities: ask.tierQuantities,
        gestures: ask.gestures,
      }),
    );
    return {
      request: { context: loaded.context, handoverAt: null, verdicts: { lateFee: null } },
      pricedAsOf: placedAt,
      fellBackToToday,
    };
  }
}

/** La demande de chargement : le panier du geste sur l'acheminement de l'origine. */
function requestOf(ask: SupplementPricingAsk): PricingRequest {
  const { origin } = ask;
  const { fulfillment } = origin;
  return {
    content: {
      fulfillmentMethod: fulfillment.method,
      deliveryAddress: fulfillment.deliveryAddress,
      deliveryAddressId: fulfillment.deliveryAddressId,
      pickupAddressId: fulfillment.pickupAddress?.siteId ?? null,
      requestedDeliveryDate: ask.serviceDay,
      note: "",
      lines: ask.lines.map((line) => ({
        sku: line.sku,
        quantity: line.quantity,
        ...(line.saleUnit === undefined ? {} : { saleUnit: line.saleUnit }),
      })),
    },
    parties: {
      companyId: origin.companyId,
      placedByUserId: origin.placedByUserId,
      placedByStaffId: ask.staffUserId,
      buyerKind: origin.buyerKind,
      exceedItemLimits: false,
      minimumsWaived: true,
    },
    revised: supplementReplayOf({ ...origin.discounts, lines: origin.lines }),
    caller: "adjustment",
    vatMethod: placementVatMethodOf(origin.companyId),
    frozenDeliveryVatMode: origin.deliveryVatMode,
    frozenAudience: frozenAudienceOf(origin),
    frozenDeliveryFee: frozenDeliveryFeeOf(origin),
    offeredDelivery: true,
    negotiated: { payerCompanyId: origin.billedCompanyId, day: ask.serviceDay },
  };
}

/** La clientèle de l'origine, lue sur les CGV qu'elle a figées. */
function frozenAudienceOf(origin: SupplementOriginRecord): CustomerAudience | null {
  return origin.salesTerms === null ? null : audienceOfSalesTerms(origin.salesTerms.document);
}

/** Le barème de livraison de l'origine, dans sa zone ; `null` en retrait. */
function frozenDeliveryFeeOf(origin: SupplementOriginRecord): FrozenDeliveryFee | null {
  const zoneId = origin.fulfillment.deliveryZoneId;
  const fee = origin.deliveryFeeAdjustment;
  return zoneId === null || fee === null
    ? null
    : { zoneId, fee, freeDeliveryThresholdCents: origin.freeDeliveryThresholdCents };
}

/** Les deux refus de la porte datée, dits comme ceux du geste ; le reste tel quel. */
function refusalOf(origin: SupplementOriginRecord, error: unknown): unknown {
  const day = instantToLocal(origin.placedAt).day;
  if (error instanceof DatedPublicPriceUnsupportedError) {
    return new DeliveredSupplementRefusedError(origin.orderNumber, { kind: "public_price", day });
  }
  if (error instanceof NoCanonicalPriceAtError) {
    return new DeliveredSupplementRefusedError(origin.orderNumber, {
      kind: "unknown_price",
      product: error.sku,
      day,
    });
  }
  return error;
}
