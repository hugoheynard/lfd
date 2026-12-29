import type {
  DeliveryRequester,
  CartAdjustment,
  CustomerAudience,
  DeliveryVatMode,
  ShopQuoteFulfillment,
} from "@lfd/contracts";

import { AppError } from "../../../../platform/shared/errors/app-error.js";
import {
  InvalidOrderFulfillmentError,
  PickupClosedAtRequestedTimeError,
} from "../../domain/errors/order-errors.js";
import type { OrderDeliveryVatReader } from "../../domain/ports/order-delivery-vat.reader.js";
import type { OrderLineClassificationReader } from "../../domain/ports/order-line-classification.reader.js";
import { windowFitsPickup } from "../../domain/services/agreed-fulfillment.js";
import type {
  BasketPricingContext,
  BasketRoute,
  PartialBasketPricingContext,
  PartialBasketRouting,
} from "../../domain/services/basket-pricing-context.js";
import type { KeptLineRefusal } from "../../domain/services/kept-line-prices.js";
import type { OrderVatMethod } from "../../domain/value-objects/order-vat-method.js";
import type { PricingCaller } from "../../../pricing/application/pricing-caller.js";
import {
  loadDeliveryZone,
  loadPickupPoint,
  refusalOrValue,
  toSnapshot,
  type Attempt,
} from "./basket-route-loading.js";
import type { CartAdjustments, PickupBuyer } from "./cart-adjustments.service.js";
import type { CustomerAudiences } from "./customer-audiences.service.js";
import type { OrderContent } from "./order-content.js";
import type { OrderLinePricing, ResolvedOrderLine } from "./order-line-pricing.service.js";
import { promotionBuyerKindOf } from "../../domain/value-objects/order-promotion-buyer-kind.js";
import type { OrderParties } from "./order-parties.js";
import {
  priceRevisedLines,
  sealingBySku,
  type RevisedFrom,
  type RevisedLines,
} from "../../revision/application/services/revised-line-pricing.js";
import type { NegotiatedPayer } from "../../domain/ports/negotiated-scope.js";

/** Le panier chargé, et ce que le chargement sait de plus que le calcul. */
export interface LoadedBasket {
  readonly context: BasketPricingContext;
  /** La clientèle, lue une fois : elle désigne les CGV que la commande porte. */
  readonly audience: CustomerAudience;
  /** Les prix gardés qu'une révision changerait (§ 10.4 des remises acquises) ; vide à la passation. */
  readonly keptRefusals: readonly KeptLineRefusal[];
}

/**
 * Le chargement : un panier chargé, ou le premier refus de lecture, rendu en
 * DONNÉE (§ 2.1). Le chargement s'arrête au premier — il n'a plus de quoi
 * lire la suite —, et c'est à l'appelant de le lever à son rang (§ 2.4).
 */
export type LoadedPricing =
  | { readonly refusals: readonly []; readonly loaded: LoadedBasket }
  | { readonly refusals: readonly [AppError]; readonly loaded: null };

/** Ce que le chargement du panier partiel reçoit du devis. */
export interface CartPricingRequest {
  readonly resolved: readonly ResolvedOrderLine[];
  readonly parties: Pick<OrderParties, "companyId" | "buyerKind" | "promotionBuyerKind">;
  /** `null` : l'acheminement n'est pas encore choisi. */
  readonly fulfillment: ShopQuoteFulfillment | null;
}

/** Le panier partiel chargé, ou le premier refus de lecture. */
export type LoadedCartPricing =
  | { readonly refusals: readonly []; readonly loaded: PartialBasketPricingContext }
  | { readonly refusals: readonly [AppError]; readonly loaded: null };

/** Ce que le chargement reçoit de l'appelant. */
export interface PricingRequest {
  readonly content: OrderContent;
  readonly parties: OrderParties;
  /** La commande qu'on révise, ou `null` à la passation. */
  readonly revised: RevisedFrom | null;
  /** L'étiquette de la sonde de coût (`pricing-caller.ts`) ; sans effet en révision. */
  readonly caller: PricingCaller;
  readonly vatMethod: OrderVatMethod;
  /** Le mode de TVA du port figé sur la commande qu'on révise (É9) ; `null` sinon. */
  readonly frozenDeliveryVatMode: DeliveryVatMode | null;
  /**
   * La clientèle figée sur la commande qu'on révise (É13, Hugo, 2026-11-03) ;
   * `null` à la passation, qui la lit au statut de la société d'aujourd'hui.
   */
  readonly frozenAudience: CustomerAudience | null;
  /**
   * Le barème de livraison figé sur la commande qu'on révise (plan
   * `documentation/livraisons/frais-et-livraison-offerte.md`, Hugo,
   * 2026-11-05) ; `null` à la passation, en retrait, ou sur une commande
   * d'avant le barème figé — le chargement résout alors celui du jour.
   */
  readonly frozenDeliveryFee: FrozenDeliveryFee | null;
  /**
   * Le port offert d'une commande issue d'un reliquat (décisions 7 et 14 du
   * `documentation/commandes/reliquat/reliquat.md`) : le seuil du franco de la route vaut 0, quelle que soit
   * la zone, à la passation comme en révision. Jamais lu d'un corps de
   * requête : la politique de la passation le pose, la révision le relit sur
   * la commande. Obligatoire : un appelant oublié ne compile pas.
   */
  readonly offeredDelivery: boolean;
  /**
   * Qui demande la livraison : l'équipe a son propre réglage pour un
   * particulier (Hugo, 2026-12-29). Absent = le client, la règle la plus fermée.
   */
  readonly deliveryRequester?: DeliveryRequester;
  /**
   * Le payeur et le jour de livraison, que le tarif convenu juge (QD8) : la
   * passation y met le payeur qu'elle vient de résoudre, la révision celui
   * copié sur la commande. Obligatoire : un appelant oublié ne compile pas.
   */
  readonly negotiated: NegotiatedPayer;
}

/**
 * **Le tarif de livraison du jour de la passation** : le barème résolu (0b)
 * et la zone où il l'a été. Une commande garde ce tarif quand on la révise —
 * un frais global relevé après la passation ne la renchérit pas. Il ne vaut
 * que pour SA zone : une révision qui livre ailleurs n'a pas de tarif figé
 * pour la nouvelle zone, et prend celui du jour — barème ET franco (Hugo,
 * 2026-11-05).
 */
export interface FrozenDeliveryFee {
  readonly zoneId: string;
  readonly fee: CartAdjustment;
  /**
   * Le seuil du franco de la ROUTE figé (1b) ; `null` = aucun n'a été figé,
   * et une révision dans la même zone prend le seuil du jour — elle ne peut
   * qu'y gagner. Une promotion qui a offert n'y entre jamais : elle est
   * rejugée (`frais-et-livraison-offerte.md`).
   */
  readonly freeDeliveryThresholdCents: number | null;
}

/**
 * **Charger une fois ce que le chiffrage d'un panier consomme** (plan
 * `documentation/pricing/centime-et-tva/le-prix-d-un-panier.md`, § 2.1,
 * lot L1a) : les prix de ligne, le classement des articles, la clientèle,
 * le point ou la zone, les promotions et les faits de l'acheteur, le mode de
 * TVA du port. Rien ici ne calcule un montant : c'est `priceBasket`.
 *
 * Les lectures se font dans l'ordre exact où la composition les faisait —
 * le golden master compare les codes de refus ET leur ordre.
 *
 * 🔴 **Jamais d'instant passé à la porte du prix**, sauf par
 * {@link loadAsPlacedOn} : elle dit « maintenant » par l'absence d'instant, et
 * un instant explicite y déclenche la lecture datée — rescellée à
 * l'historique canonique, qui ne porte que le prix pro. L'unicité du
 * « maintenant » est celle du contexte de requête (CLAUDE.md § 3.2). La
 * variante datée est celle du complément constaté après coup, et de lui seul
 * (`le-pointage-et-les-rattrapages.md`).
 */
export class PricingContext {
  constructor(
    private readonly linePricing: OrderLinePricing,
    private readonly adjustments: CartAdjustments,
    private readonly classifications: OrderLineClassificationReader,
    private readonly audiences: CustomerAudiences,
    private readonly deliveryVat: OrderDeliveryVatReader,
  ) {}

  /** Charge le panier ; un refus de lecture arrête le chargement et revient en donnée. */
  load(request: PricingRequest): Promise<LoadedPricing> {
    return this.loadPriced(request, () => this.priceLines(request));
  }

  /**
   * **Le panier tel que la passation d'une commande d'origine l'aurait
   * chargé** — la variante datée de {@link load}, pour le complément constaté
   * après coup (`le-pointage-et-les-rattrapages.md`). Les lignes passent
   * par la seule entrée datée de la porte
   * (`OrderLinePricing.resolveAsPlacedOn`), à l'instant de la passation de
   * l'origine et au palier de la quantité totale ; tout le reste est le
   * chargement de {@link load}, avec les options que l'appelant pose : le port
   * offert, le rejeu des remises de l'origine (`revised`, jamais une promotion
   * jugée à neuf), le barème et le mode de TVA figés, le tarif convenu.
   */
  loadAsPlacedOn(request: PricingRequest, asPlaced: PlacedOnPricing): Promise<LoadedPricing> {
    return this.loadPriced(request, async () => {
      const resolved = await this.linePricing.resolveAsPlacedOn(
        request.content.lines,
        { ...request.parties, negotiated: request.negotiated },
        asPlaced.placedAt,
        asPlaced.tierQuantities,
      );
      return {
        lines: resolved.map((entry) => entry.line),
        refusals: [],
        sealing: sealingBySku(resolved),
      };
    });
  }

  private async loadPriced(
    request: PricingRequest,
    priceLines: () => Promise<RevisedLines>,
  ): Promise<LoadedPricing> {
    const lines = await refusalOrValue(priceLines);
    if ("refusal" in lines) {
      return refused(lines.refusal);
    }
    const priced = lines.value;
    // Produit et famille, lus UNE fois et figés sur chaque ligne : ce qui dira
    // demain pourquoi une ligne était exclue de la remise (plan des exclusions).
    // La clientèle, lue UNE fois, avec le statut d'où elle est tirée : les
    // promotions panier le lisent (plan des promotions, L5). En révision, la
    // clientèle est celle de la COMMANDE (É13, Hugo, 2026-11-03) : un point
    // ou une livraison ouverts aux pros le restent pour une commande pro,
    // même si la société a changé de statut depuis.
    // Les deux lectures partent ensemble : aucune ne refuse, et aucune
    // n'attend l'autre (2026-11-04).
    const [known, standing] = await Promise.all([
      this.classifications.classify(priced.lines.map((line) => line.sku)),
      this.audiences.standingOf(request.parties.companyId),
    ]);
    const audience = request.frozenAudience ?? standing.audience;
    const { companyStatus } = standing;
    const buyer: PickupBuyer = {
      audience,
      companyId: request.parties.companyId,
      companyStatus,
      // Le public des promotions, figé ou établi — jamais la porte seule (B2).
      buyerKind: promotionBuyerKindOf(request.parties),
    };
    const routed = await this.routeOf(request.content, buyer, {
      frozenFee: request.frozenDeliveryFee,
      offeredDelivery: request.offeredDelivery,
      requester: request.deliveryRequester ?? "customer",
    });
    if ("refusal" in routed) {
      return refused(routed.refusal);
    }
    // Lu sur TOUTE passation, retrait compris : le mode se fige sur la commande
    // (V3) ; une révision garde le sien (É9).
    const currentVatMode = await this.deliveryVat.current();
    return {
      refusals: [],
      loaded: {
        context: {
          lines: priced.lines,
          sealing: priced.sealing,
          known,
          route: routed.value.route,
          promotions: routed.value.promotions,
          replayed: request.revised,
          deliveryVatMode: request.frozenDeliveryVatMode ?? currentVatMode,
        },
        audience,
        keptRefusals: priced.refusals,
      },
    };
  }

  /**
   * **Le panier partiel du devis** (§ 2.5) : lignes déjà tarifées (le devis
   * retire d'abord les unités changées, É1), acheminement s'il est choisi.
   * Les lectures de {@link load}, dans son ordre ; la tranche n'est pas
   * opposée (É5) : le devis ne refuse pas ce qu'il ne refusait pas.
   */
  async loadCart(request: CartPricingRequest): Promise<LoadedCartPricing> {
    const { resolved, parties } = request;
    const lines = resolved.map((entry) => entry.line);
    // Toujours classé (É2) : une lecture par panier, sans prédicat.
    // Le classement et la clientèle ne refusent rien : ils partent ensemble.
    const [known, { audience, companyStatus }] = await Promise.all([
      this.classifications.classify(lines.map((line) => line.sku)),
      this.audiences.standingOf(parties.companyId),
    ]);
    const buyer: PickupBuyer = {
      audience,
      companyId: parties.companyId,
      companyStatus,
      buyerKind: promotionBuyerKindOf(parties),
    };
    const routed = await this.cartRouteOf(request.fulfillment, buyer);
    if ("refusal" in routed) {
      return { refusals: [routed.refusal], loaded: null };
    }
    const deliveryVatMode = await this.deliveryVat.current();
    return {
      refusals: [],
      loaded: {
        ...routed.value,
        lines,
        sealing: sealingBySku(resolved),
        known,
        replayed: null,
        deliveryVatMode,
      },
    };
  }

  private async cartRouteOf(
    fulfillment: ShopQuoteFulfillment | null,
    buyer: PickupBuyer,
  ): Promise<Attempt<PartialBasketRouting>> {
    if (fulfillment === null) {
      return { value: { route: null, promotions: null } };
    }
    if (fulfillment.method === "pickup") {
      const loaded = await loadPickupPoint(this.adjustments, fulfillment.pickupAddressId, buyer);
      return "refusal" in loaded
        ? loaded
        : { value: { route: { method: "pickup" }, promotions: loaded.value.promotions } };
    }
    const zone = await loadDeliveryZone(
      this.adjustments,
      fulfillment.codePostal,
      buyer,
      "customer",
    );
    if ("refusal" in zone) {
      return zone;
    }
    const { zoneId, fee, freeDeliveryThresholdCents, promotions, deliveryFeePromotions } =
      zone.value;
    return {
      value: {
        route: {
          method: "delivery",
          zoneId,
          fee,
          freeDeliveryThresholdCents,
          deliveryFeePromotions,
        },
        promotions,
      },
    };
  }

  /**
   * Les lignes tarifées. À la passation, toutes passent par la résolution qui
   * facture ; en révision, {@link priceRevisedLines} — les lignes gardées à
   * leur prix figé, retarifées pour être comparées quand leur quantité change.
   */
  private async priceLines(request: PricingRequest): Promise<RevisedLines> {
    const { content, parties, revised } = request;
    if (revised === null) {
      const resolved = await this.linePricing.resolve(
        content.lines,
        { ...parties, negotiated: request.negotiated },
        request.caller,
      );
      return {
        lines: resolved.map((entry) => entry.line),
        refusals: [],
        sealing: sealingBySku(resolved),
      };
    }
    return priceRevisedLines(this.linePricing, content.lines, parties, revised, {
      vatMethod: request.vatMethod,
      negotiated: request.negotiated,
    });
  }

  /**
   * Le point ou la zone, et les promotions de cet acheminement. **Retrait** :
   * le point choisi ou présélectionné, puis la tranche contre ses fenêtres.
   * **Coursier** : la zone déduite du code postal livré — toujours lue, car
   * elle dit si la livraison reste ouverte et quelles promotions s'y lisent ;
   * son barème cède au barème figé quand la révision livre la même zone.
   * Le port offert remplace le seuil par 0 : le barème reste lu et figé, le
   * franco est toujours atteint, et `priceBasket` met le frais à zéro.
   */
  private async routeOf(
    content: OrderContent,
    buyer: PickupBuyer,
    {
      frozenFee,
      offeredDelivery,
      requester,
    }: {
      readonly frozenFee: FrozenDeliveryFee | null;
      readonly offeredDelivery: boolean;
      readonly requester: DeliveryRequester;
    },
  ): Promise<Attempt<Pick<BasketPricingContext, "route" | "promotions">>> {
    if (content.fulfillmentMethod === "pickup") {
      return this.pickupRouteOf(content, buyer);
    }
    // Coursier — le schéma garantit l'adresse ; on garde une défense typée.
    const address = content.deliveryAddress;
    if (address === null) {
      return {
        refusal: new InvalidOrderFulfillmentError("Adresse de livraison requise en coursier."),
      };
    }
    const zone = await loadDeliveryZone(this.adjustments, address.codePostal, buyer, requester);
    if ("refusal" in zone) {
      return zone;
    }
    const { zoneId, globalWindowMode, promotions, deliveryFeePromotions } = zone.value;
    // Même zone : le tarif de la passation, barème et franco. Autre zone :
    // ceux du jour de la nouvelle zone (Hugo, 2026-11-05).
    const tariff = frozenFee !== null && frozenFee.zoneId === zoneId ? frozenFee : zone.value;
    // Une commande passée SANS franco n'a figé aucun seuil : elle prend celui
    // du jour, et ne peut qu'y gagner (tranché le 2026-11-05, Hugo n'en fait
    // pas un réglage). Un seuil figé, lui, reste celui de la passation. Le
    // seuil figé est celui de la ROUTE : une promotion qui a offert n'y entre
    // jamais (§ 2.8, B3). Elle est rejugée avec celles du jour — vivante,
    // éligible, dans la zone —, et n'offre plus si elle a pris fin.
    const threshold = offeredDelivery
      ? OFFERED_DELIVERY_THRESHOLD_CENTS
      : (tariff.freeDeliveryThresholdCents ?? zone.value.freeDeliveryThresholdCents);
    const route: BasketRoute = {
      method: "delivery",
      zoneId,
      address,
      fee: tariff.fee,
      freeDeliveryThresholdCents: threshold,
      deliveryFeePromotions,
      globalWindowMode,
    };
    return { value: { route, promotions } };
  }

  private async pickupRouteOf(
    content: OrderContent,
    buyer: PickupBuyer,
  ): Promise<Attempt<Pick<BasketPricingContext, "route" | "promotions">>> {
    const loaded = await loadPickupPoint(this.adjustments, content.pickupAddressId, buyer);
    if ("refusal" in loaded) {
      return loaded;
    }
    const { point, promotions } = loaded.value;
    // La tranche doit tenir dans l'UNE des fenêtres du point — jamais dans
    // leur union : entre le créneau pro et l'ouverture publique il peut y
    // avoir porte close.
    if (!windowFitsPickup(content.requestedWindow ?? null, point.opening)) {
      return { refusal: new PickupClosedAtRequestedTimeError() };
    }
    return { value: { route: { method: "pickup", point: toSnapshot(point) }, promotions } };
  }
}

/**
 * L'instant d'une passation d'origine, et par SKU la quantité sur laquelle le
 * palier se juge (`OrderLinePricing.resolveAsPlacedOn`).
 */
export interface PlacedOnPricing {
  readonly placedAt: Date;
  readonly tierQuantities: ReadonlyMap<string, number>;
}

/** Le seuil du port offert : une base de marchandises vaut toujours 0 ou plus. */
const OFFERED_DELIVERY_THRESHOLD_CENTS = 0;

function refused(refusal: AppError): LoadedPricing {
  return { refusals: [refusal], loaded: null };
}

/**
 * **Le panier chargé, ou le refus levé** — au rang où l'appelant l'appelle
 * (§ 2.4, étape 4).
 *
 * @throws {AppError} le premier refus de lecture : SKU inconnu, article
 * réservé, unité ou minimum, point ou livraison fermé à la clientèle, tranche
 * hors des fenêtres du point.
 */
export function loadedOrRefused(pricing: LoadedPricing): LoadedBasket {
  if (pricing.loaded === null) {
    throw pricing.refusals[0];
  }
  return pricing.loaded;
}
