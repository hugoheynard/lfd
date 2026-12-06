import { InMemoryOfferedOptionGroups } from "../../../../catalog/infrastructure/in-memory-offered-option-groups.js";
import {
  type AudiencePickupDiscount,
  DEFAULT_DELIVERY_AVAILABILITY,
  type DeliveryAvailabilityView,
  type DeliveryVatMode,
  type DeliveryZoneView,
  type PickupAddressView,
} from "@lfd/contracts";

import type { Clock } from "../../../../../platform/time/clock.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  FixedStopwatch,
  RecordingTimings,
} from "../../../../../platform/metrics/__tests__/metrics-doubles.js";
import { noSaleOperations } from "../../../../catalog/application/__tests__/sale-operations-doubles.js";
import { PAINS } from "../../../../catalog/domain/__tests__/families.fixture.js";
import { CanonicalPriceHistoryReader } from "../../../../catalog/domain/ports/canonical-price-history.reader.js";
import type { UnsealedCatalogItem } from "../../../../catalog/domain/ports/product-catalog.reader.js";
import { InMemoryProductCatalog } from "../../../../catalog/infrastructure/in-memory-product-catalog.js";
import { DeliveryAvailabilityReader } from "../../../../delivery-availability/domain/ports/delivery-availability.reader.js";
import { zoneFees } from "../../../../delivery-zones/application/__tests__/delivery-zone-fee.doubles.js";
import { PickupAddressRepository } from "../../../../pickup-addresses/domain/pickup-address.repository.js";
import { ownPricingParties } from "../../../../pricing/application/__tests__/pricing-parties.doubles.js";
import { Pricer } from "../../../../pricing/application/pricer.js";
import { PricingMaterialsLoader } from "../../../../pricing/application/pricing-materials.loader.js";
import type { CompanyMercuriale } from "../../../../pricing/domain/entities/company-mercuriale.js";
import type { PriceRule } from "../../../../pricing/domain/price-rule.js";
import type { OrderVoucher } from "../../../domain/entities/order.js";
import { FixedLineClassifications } from "../../../domain/ports/__tests__/line-classification-doubles.js";
import {
  CompanyStatusReader,
  type OrderCompanyStatus,
} from "../../../domain/ports/company-status.reader.js";
import { LoyaltyVoucherQuoteReader } from "../../../domain/ports/loyalty-voucher-quote.reader.js";
import type { OrderLineClassification } from "../../../domain/ports/order-line-classification.reader.js";
import { PreferredPickupReader } from "../../../domain/ports/preferred-pickup.reader.js";
import { FixedDeliveryVat } from "../../commands/__tests__/fixed-delivery-vat.js";
import { CartAdjustments } from "../cart-adjustments.service.js";
import { CustomerAudiences } from "../customer-audiences.service.js";
import { OrderLinePricing } from "../order-line-pricing.service.js";
import { OrderOperations } from "../order-operations.service.js";
import { ShopCartQuoting } from "../shop-cart-quoting.service.js";
import { CatalogViewers } from "../../../../catalog/application/catalog-viewers.service.js";
import { InMemoryServedCompanies } from "../../../../catalog/infrastructure/in-memory-served-companies.js";
import { linePromotionSupply } from "../../../../promotions/application/__tests__/promotion-supply.doubles.js";
import type { LivePromotion } from "../../../../promotions/domain/live-promotion.js";
import {
  basketPromotions,
  guestSignInOffer,
  pointDiscountPromotions,
  deliveryFeePromotions,
} from "./basket-promotions.doubles.js";
import type { GuestSignInOffer } from "../guest-sign-in-offer.service.js";
import type { ForeseenLateFee } from "../foreseen-late-fee.service.js";
import { foreseenLateFeeOf } from "./foreseen-late-fee.doubles.js";
import { UnboundedNegotiatedScope } from "./negotiated-scope.doubles.js";
import type { OrderPayerReader } from "../../../domain/ports/order-payer.reader.js";
import { ownPayers } from "../../commands/__tests__/payer-doubles.js";
import type { NegotiatedScope } from "../../../domain/ports/negotiated-scope.js";
import type { CatalogPricing } from "../../../../catalog/domain/catalog-pricing.js";

/**
 * Le devis de la boutique monté sur ses VRAIS services, ports doublés à la
 * main — partagé par les specs du devis (assiette de la remise, paniers pro
 * figés, voie B).
 */
export const PRICED_AT = new Date("2026-01-15T09:00:00.000Z");

/** Un article du catalogue, rangé dans les pains. */
export function catalogItem(
  sku: string,
  name: string,
  unitPriceMillicents: number,
  vatRate: number,
): UnsealedCatalogItem {
  return {
    family: PAINS,
    allergens: null,
    orderTimeLimit: null,
    sku,
    name,
    unitPriceMillicents,
    vatRate,
  };
}

class NoPriceHistory extends CanonicalPriceHistoryReader {
  pricingAt(): Promise<ReadonlyMap<string, CatalogPricing>> {
    return Promise.resolve(new Map());
  }
  startsAt(): Promise<Date | null> {
    return Promise.resolve(null);
  }
}

class OnePoint extends PickupAddressRepository {
  constructor(private readonly point: PickupAddressView) {
    super();
  }
  list(): Promise<readonly PickupAddressView[]> {
    return Promise.resolve([this.point]);
  }
  resolve(): Promise<PickupAddressView | null> {
    return Promise.resolve(this.point);
  }
}

class Open extends DeliveryAvailabilityReader {
  current(): Promise<DeliveryAvailabilityView> {
    return Promise.resolve(DEFAULT_DELIVERY_AVAILABILITY);
  }
}

class NoPreference extends PreferredPickupReader {
  preferredPickupOf(): Promise<string | null> {
    return Promise.resolve(null);
  }
}

class CompanyAt extends CompanyStatusReader {
  constructor(private readonly status: OrderCompanyStatus | null) {
    super();
  }
  companyStatusOf(): Promise<OrderCompanyStatus | null> {
    return Promise.resolve(this.status);
  }
}

/** Le bon nommé au devis, ou aucun : sans bon, la lecture ne doit pas être appelée. */
class VoucherOf extends LoyaltyVoucherQuoteReader {
  constructor(private readonly valueCents: number | null) {
    super();
  }
  quote(voucherId: string): Promise<OrderVoucher> {
    return this.valueCents === null
      ? Promise.reject(new Error("aucun bon dans ce devis"))
      : Promise.resolve({ id: voucherId, valueCents: this.valueCents });
  }
}

const empty = () => Promise.resolve([]);

/**
 * Les décisions de prix que le devis lit — aucune par défaut. Rendues telles
 * quelles, sans filtre de portée : c'est le domaine qui juge qui vise quoi.
 */
export interface QuotingDecisions {
  readonly rules?: readonly PriceRule[];
  /** Les promotions de ligne — l'étage `promotion` depuis L12. */
  readonly promotions?: readonly LivePromotion[];
  readonly mercuriale?: CompanyMercuriale | null;
}

/**
 * La tarification des lignes sur ce catalogue et ces décisions. `clock` et
 * `history` : la pendule et l'historique canonique de la porte du prix — par
 * défaut figée et vide ; une suite qui éprouve « jamais d'instant passé »
 * (`le-prix-d-un-panier.md`, § 2.1) y met le mur qui avance.
 */
export function pricingOf(
  catalog: readonly UnsealedCatalogItem[],
  decisions: QuotingDecisions = {},
  gate: {
    readonly clock?: Clock;
    readonly history?: CanonicalPriceHistoryReader;
    /** Le tarif convenu des payeurs ; par défaut, aucun n'est sur devis de période. */
    readonly scope?: NegotiatedScope;
    /** Les groupes d'options par SKU ; par défaut, aucun. */
    readonly options?: InMemoryOfferedOptionGroups;
  } = {},
): OrderLinePricing {
  const rules = () => Promise.resolve([...(decisions.rules ?? [])]);
  const mercuriale = () => Promise.resolve(decisions.mercuriale ?? null);
  const loader = new PricingMaterialsLoader(
    {
      listArchived: empty,
      inScopes: rules,
      inScopesAt: rules,
      candidatesFor: empty,
      listAll: empty,
    },
    {
      liveFor: mercuriale,
      liveAsOf: mercuriale,
      listFor: empty,
      liveEverywhere: empty,
    },
    { inScopes: empty, inScopesAt: empty, candidatesFor: empty, listAll: empty },
    { volumesFor: () => Promise.resolve(new Map()) },
    { inScopes: empty, inScopesAt: empty, candidatesFor: empty, listAll: empty },
    { liveFor: empty, liveAsOf: empty },
    {
      volumesFor: () => Promise.resolve(new Map<string, number>()),
      committedVolumesFor: () => Promise.resolve(new Map<string, number>()),
    },
    linePromotionSupply(decisions.promotions ?? []),
  );
  const pricer = new Pricer(
    loader,
    gate.clock ?? new FixedClock(PRICED_AT),
    gate.history ?? new NoPriceHistory(),
    ownPricingParties(),
    new RecordingTimings(),
    new FixedStopwatch(),
  );
  return new OrderLinePricing(
    new InMemoryProductCatalog(catalog),
    pricer,
    new CatalogViewers(new InMemoryServedCompanies()),
    gate.scope ?? new UnboundedNegotiatedScope(),
    gate.options ?? new InMemoryOfferedOptionGroups(),
  );
}

/** Ce qui varie d'un devis à l'autre ; tout le reste est fixé. */
export interface QuotingSetup {
  readonly catalog: readonly UnsealedCatalogItem[];
  readonly b2c?: AudiencePickupDiscount | null;
  readonly b2b?: AudiencePickupDiscount | null;
  readonly zone?: DeliveryZoneView | null;
  readonly deliveryVatMode?: DeliveryVatMode;
  readonly classified?: Readonly<Record<string, OrderLineClassification>>;
  readonly companyStatus?: OrderCompanyStatus | null;
  readonly voucherCents?: number | null;
  readonly decisions?: QuotingDecisions;
  /** Ce qu'une connexion ouvrirait (L10) ; par défaut, aucune promotion. */
  readonly signIn?: GuestSignInOffer;
  /**
   * Les promotions panier, posées telles quelles (lot M7) — au lieu des
   * remises `b2c` / `b2b` du point, lues en promotions.
   */
  readonly basketPromotions?: readonly LivePromotion[];
  /** Les promotions « Livraison offerte » vivantes ; aucune par défaut. */
  readonly deliveryFeePromotions?: readonly LivePromotion[];
  /** La surtaxe prévue (plan `le-prix-d-un-panier.md`, T1) ; par défaut, aucune règle d'heure. */
  readonly lateFee?: ForeseenLateFee;
  /** Le payeur de la société ; par défaut, chacune paie seule et n'est pas maison. */
  readonly payers?: OrderPayerReader;
}

/**
 * Le point « Labo », la zone et les promotions du devis — les lectures
 * d'acheminement que partagent les devis A (boutique) et B (`OrderQuoting`).
 */
export function cartAdjustmentsOf(setup: QuotingSetup): CartAdjustments {
  const point: PickupAddressView = {
    id: "pickup_1",
    label: "Labo",
    ligne1: "5 rue du Four",
    ligne2: "",
    codePostal: "75002",
    ville: "Paris",
    pays: "France",
    discounts: { b2b: setup.b2b ?? null, b2c: setup.b2c ?? null },
    opening: { publicOpening: null, proPickup: null },
  };
  const classifications = new FixedLineClassifications(setup.classified ?? {});
  return new CartAdjustments(
    new OnePoint(point),
    zoneFees(setup.zone === undefined || setup.zone === null ? [] : [setup.zone]),
    new Open(),
    new NoPreference(),
    setup.basketPromotions === undefined
      ? pointDiscountPromotions(new OnePoint(point), classifications)
      : basketPromotions(setup.basketPromotions, classifications, new FixedClock(PRICED_AT)),
    deliveryFeePromotions(setup.deliveryFeePromotions ?? [], new FixedClock(PRICED_AT)),
  );
}

/** La clientèle tirée du statut de la société posé par le devis. */
export function audiencesOf(setup: Pick<QuotingSetup, "companyStatus">): CustomerAudiences {
  return new CustomerAudiences(new CompanyAt(setup.companyStatus ?? null));
}

export function quotingOf(setup: QuotingSetup): ShopCartQuoting {
  return new ShopCartQuoting(
    pricingOf(setup.catalog, setup.decisions),
    cartAdjustmentsOf(setup),
    audiencesOf(setup),
    new OrderOperations(noSaleOperations(PRICED_AT)),
    new VoucherOf(setup.voucherCents ?? null),
    new FixedClock(PRICED_AT),
    new FixedDeliveryVat(setup.deliveryVatMode ?? "standard"),
    setup.signIn ?? guestSignInOffer(),
    new FixedLineClassifications(setup.classified ?? {}),
    setup.lateFee ?? foreseenLateFeeOf({ now: PRICED_AT, catalog: setup.catalog }),
    setup.payers ?? ownPayers(),
  );
}
