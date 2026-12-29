import {
  ORDER_REVISION_CHANGES,
  // Aliasé comme dans `order.ts` : `OrderFulfillmentInput` désigne le mode + les adresses.
  type OrderFulfillment as AgreedFulfillment,
  type CartAdjustment,
  type ContentLocale,
  type DeliveryVatMode,
  type LateFeeAdjustment,
  type OrderRevisionChange,
  type OrderStatus,
  type PaymentStatus,
} from "@lfd/contracts";
import type { OrderOfferReason } from "../../../domain/value-objects/order-offer.js";
import { orderPretaxCents } from "@lfd/money";

import {
  FrozenLinePriceChangedError,
  RevisionBelowVoucherError,
  RevisionFreesAccountOrderError,
  RevisionRequiresPaymentError,
  ShortfallDecidedRevisionError,
  UnchangedOrderRevisionError,
} from "../errors/order-revision-errors.js";
import type { RevisableDiscount } from "../../../domain/services/basket-discount-replay.js";
import type { FixedCustomerCancellation } from "../../../cancellation/domain/services/customer-cancellation-window.js";
import { isCardSettlement } from "../services/order-revisability.js";
import { settlementRegimeOf } from "../../../domain/services/settlement-regime.js";
import type { IntendedSettlement } from "../../../domain/value-objects/intended-settlement.js";
import type { SettlementVenue } from "../../../domain/value-objects/settlement-venue.js";
import { ensureShopTillStaysPickup } from "../services/shop-till-revision.js";
import { markedLinesOf, type OrderGiftLine } from "../../../domain/value-objects/gift-line.js";
import type { OrderLineSnapshot } from "../../../domain/value-objects/order-line.js";
import type { PromotionBuyerKind } from "../../../../promotions/domain/promotion-targeting.js";
import type { OrderBuyerKind } from "../../../domain/value-objects/order-buyer-kind.js";
import type { OrderVatMethod } from "../../../domain/value-objects/order-vat-method.js";
import type {
  OrderEntryOrigin,
  OrderEntryShortcut,
  OrderSupply,
} from "../../../domain/value-objects/order-supply.js";
import type { RefundPosition } from "../../../domain/value-objects/refund-position.js";
import type { OrderPricingNotes } from "../../../domain/entities/order-priced-draft.js";
import type {
  OrderDiscountLabel,
  OrderFulfillmentInput,
  OrderPrincipal,
  OrderSalesTerms,
  OrderToPlace,
} from "../../../domain/entities/order-shapes.js";

/**
 * **La commande telle qu'on la modifie** (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification ») : sa révision
 * courante, ce qui ne change pas (payeur, société, clientèle, CGV, langue,
 * surtaxe), et la composition qu'une révision remplace.
 */
export interface RevisableOrder {
  readonly orderId: string;
  readonly orderNumber: string;
  /** `0` à la passation, `+1` à chaque modification (R7). */
  readonly revision: number;
  readonly companyId: string | null;
  readonly billedCompanyId: string | null;
  readonly principal: OrderPrincipal | null;
  readonly placedByUserId: string;
  readonly placedByStaffId: string | null;
  /** Figé à la passation et RELU ici : la révision ne connaît pas la route d'origine (§ 13.7). */
  readonly buyerKind: OrderBuyerKind;
  /**
   * Le public des promotions figé à la saisie d'une fiche, `null` : se lit
   * avec `buyerKind`. Tout ce qui rechiffre la commande lit
   * `promotionBuyerKindOf`, jamais le réglage du jour.
   */
  readonly promotionBuyerKind: PromotionBuyerKind | null;
  readonly status: OrderStatus;
  readonly paymentStatus: PaymentStatus;
  readonly totalCents: number;
  /**
   * Le motif d'une commande offerte, absent sinon : la révision le relit ici
   * pour que la commande reste offerte (`offerCarriedOn`).
   */
  readonly offer?: OrderOfferReason;
  /** Où le règlement se fait hors de chez nous, figé à la passation (`SettlementVenue`), ou `null`. */
  readonly settlementVenue: SettlementVenue | null;
  /**
   * Le règlement voulu à la passation, `null` avant la colonne : une commande
   * voulue au compte reste au compte, total nul compris.
   */
  readonly intendedSettlement: IntendedSettlement | null;
  /**
   * Le port offert — reliquat, ou geste de l'équipe — ne se retire pas : la
   * révision force le seuil du franco à 0, quelle que soit la zone.
   */
  readonly deliveryOffered: boolean;
  /** Le HT de la composition écrite (`orderPretaxCents`), relu pour l'ancien HT de l'e-mail. */
  readonly pretaxCents: number;
  /**
   * Son départ incomplet est décidé (E6b) : elle ne se modifie plus, pour que
   * la décision et la commande ne divergent jamais. Relu sous le verrou de
   * `orders` par la révision (`OrderRevisionRepository.lock`).
   */
  readonly shortfallDecided: boolean;
  readonly stripePaymentIntentId: string | null;
  readonly cancelledAt: Date | null;
  readonly refunds: RefundPosition;
  /** Le jour de service `AAAA-MM-JJ`, ou `null`. */
  readonly serviceDay: string | null;
  /**
   * D'où vient la marchandise, figé à la passation (plan du jour J, §13) : une
   * commande `shelf` ne change ni de mode, ni de journée, ni de point.
   */
  readonly supply: OrderSupply;
  /**
   * La vitrine source d'une `shelf`, relue pour être reportée ; `null` hors
   * `shelf` et sur une commande d'avant la colonne (repli : son point de retrait).
   */
  readonly shelfSiteId: string | null;
  /** Le raccourci de saisie, relu pour être reporté tel quel. */
  readonly entryShortcut: OrderEntryShortcut | null;
  /** D'où vient la saisie de l'équipe, relue pour être reportée telle quelle. */
  readonly entryOrigin: OrderEntryOrigin | null;
  readonly fulfillment: OrderFulfillmentInput;
  readonly agreed: AgreedFulfillment;
  readonly note: string;
  readonly lines: readonly OrderLineSnapshot[];
  /** Le cadeau rangé à part ; absent : aucun, ou une ligne marquée de `lines`. */
  readonly gift?: OrderGiftLine;
  /**
   * Le mode de TVA du port figé à la passation (V3), repris par la révision ;
   * `null` sur une commande d'avant le réglage — la révision lit alors le
   * réglage, comme la passation l'aurait fait.
   */
  readonly deliveryVatMode: DeliveryVatMode | null;
  /**
   * Le barème de livraison figé à la passation (`delivery_fee_adjustment`),
   * que la révision reprend au lieu de résoudre celui du jour (plan
   * `frais-et-livraison-offerte.md`, Hugo, 2026-11-05). `null` : retrait, ou
   * commande d'avant le 2026-09-09 — la révision résout alors celui du jour.
   */
  readonly deliveryFeeAdjustment: CartAdjustment | null;
  /**
   * Le seuil du franco figé à la passation (`free_delivery_threshold_cents`,
   * 1b) : la révision rejuge le franco contre lui, jamais contre le réglage du
   * jour (Hugo, 2026-11-05). `null` : la commande n'a pas eu de franco.
   */
  readonly freeDeliveryThresholdCents: number | null;
  /**
   * La promotion panier figée (L9) ; `null` = aucune, OU une commande d'avant
   * L9 (« inconnu ») — la révision se rabat alors sur `discountAdjustment`.
   */
  readonly discountPromotionId: string | null;
  /** L'ajustement de la remise figé à la passation, `null` sans remise. */
  readonly discountAdjustment: CartAdjustment | null;
  /**
   * Les remises de panier ACTIVES, relues dans `order_discounts` par rang
   * (plan des promotions, § 18.9, M3) — vide pour une commande qui n'en a pas
   * de ligne : remise nulle, ou commande pas encore reprise. L9 lit alors
   * les colonnes figées.
   */
  readonly activeDiscounts: readonly RevisableDiscount[];
  /** Le libellé figé de la remise unique (colonnes) — rejoué sans table (§ 10.2). */
  readonly discountLabel: OrderDiscountLabel | null;
  /** La remise figée, HT — ce que garde une remise reprise sans ajustement. */
  readonly discountCents: number;
  /** Son TTC, commande `exact_ht` seulement. */
  readonly discountTtcCents: number | null;
  /** L'ajustement de la surtaxe tardive figé à la passation, `null` sans surtaxe (R4). */
  readonly lateFeeAdjustment: LateFeeAdjustment | null;
  /**
   * Comment ses montants ont été composés — relu sur la commande, jamais sur
   * sa clientèle : une commande `line_ht` révisée reste `line_ht` (plan du
   * centime, § 5, « La révision d'une commande »).
   */
  readonly vatMethod: OrderVatMethod;
  /**
   * Le bon imputé à la passation, et ce qu'il a servi **dans l'unité de la
   * méthode** : HT pour `line_ht`, valeur faciale TTC pour `exact_ht`.
   */
  readonly voucher: { readonly id: string; readonly appliedCents: number } | null;
  /** `null` sur une commande d'avant les CGV figées — elle ne se modifie pas. */
  readonly salesTerms: OrderSalesTerms | null;
  readonly locale: ContentLocale | null;
  readonly catalogVersionId: string | null;
  /** Le délai d'annulation figé à la passation — la révision le reporte. */
  readonly customerCancellation: FixedCustomerCancellation;
  /** L'instant figé ; seul, il dit le délai d'une commande d'avant la colonne du délai. */
  readonly customerCancellableUntil: Date | null;
}

/**
 * Qui modifie : le client (sous son mur, jusqu'à l'heure limite) ou l'équipe
 * (jusqu'à l'inscription au fournil) — R1.
 */
export type RevisionActor =
  | { readonly kind: "customer"; readonly userId: string }
  | { readonly kind: "staff"; readonly staffId: string };

/** Ce qu'une révision change — le résumé du fait `order.revised` (valeurs du contrat). */
export const REVISION_CHANGES = ORDER_REVISION_CHANGES;
export type RevisionChange = OrderRevisionChange;

/** Les changements qui déplacent la commande pour la livraison (transfert, géocodage). */
const ROUTE_CHANGES: ReadonlySet<RevisionChange> = new Set([
  "date",
  "method",
  "pickup_point",
  "delivery_address",
]);

/**
 * **Une révision prête à écrire** : la nouvelle composition (`state`, la forme
 * de la passation), la révision qu'elle corrige, et ce qu'elle a changé.
 */
export interface OrderRevisionToSave {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly placedByUserId: string;
  /** La révision corrigée — l'écriture est conditionnée sur elle (R7). */
  readonly fromRevision: number;
  readonly toRevision: number;
  readonly previousServiceDay: string | null;
  readonly serviceDay: string | null;
  readonly state: OrderToPlace;
  readonly changes: readonly RevisionChange[];
  readonly totalBeforeCents: number;
  readonly totalAfterCents: number;
  /** Le HT avant et après (`orderPretaxCents`) — l'e-mail d'un pro le dit. */
  readonly pretaxBeforeCents: number;
  readonly pretaxAfterCents: number;
  /**
   * Ce que le chiffrage de la révision a dit en plus des montants — les
   * remises rejouées refusées, les promotions écartées. Jamais persisté.
   */
  readonly pricingNotes: OrderPricingNotes;
  /** Mode, date, point ou adresse ont changé : la livraison doit la reprendre. */
  readonly routeChanged: boolean;
  /** Au compte : la ligne d'encaissement suit le nouveau total. */
  readonly onAccount: boolean;
}

/**
 * Une commande dont le départ incomplet est décidé ne se modifie plus (E6b,
 * plan E6 § 12.2) : la décision et la commande ne divergent jamais. Jugé par
 * {@link Order.recompose} et, sous le verrou, par la révision.
 *
 * @throws {ShortfallDecidedRevisionError}
 */
export function ensureNoShortfallDecision(order: RevisableOrder): void {
  if (order.shortfallDecided) {
    throw new ShortfallDecidedRevisionError(order.orderId);
  }
}

/**
 * **La révision, jugée sur la nouvelle composition** : prix figés tenus (R3),
 * bon imputé couvert (R4), régime inchangé (M1). Le « au moins un changement »
 * (R6) est à part ({@link ensureChanged}) : le devis montre aussi un panier
 * qu'on n'a pas encore touché.
 *
 * @throws {FrozenLinePriceChangedError} une ligne déjà présente a changé de prix.
 * @throws {RevisionBelowVoucherError} le total passerait sous le bon imputé.
 * @throws {RevisionRequiresPaymentError} une commande gratuite deviendrait payante.
 * @throws {RevisionFreesAccountOrderError} une commande au compte deviendrait gratuite.
 * @throws {ShopTillOrderRevisedToDeliveryError} une commande à régler en boutique passerait en livraison.
 */
export function revisionOf(
  order: RevisableOrder,
  state: OrderToPlace,
): Omit<OrderRevisionToSave, "pricingNotes"> {
  ensureFrozenPrices(order.lines, state);
  ensureVoucherCovered(order, state);
  ensureShopTillStaysPickup(order, state.fulfillmentMethod);
  // Le lieu est figé en base à la passation : la composition révisée le garde.
  // L'offre se relit sur la commande (`offerCarriedOn`) : avant et après, la même.
  const offered = order.offer !== undefined;
  const before = settlementRegimeOf(
    order.paymentStatus,
    order.totalCents,
    order.settlementVenue,
    offered,
    order.intendedSettlement,
  );
  // Le règlement voulu se relit sur la commande : la composition révisée ne
  // le décide pas.
  const after = settlementRegimeOf(
    state.paymentStatus,
    state.totalCents,
    order.settlementVenue,
    offered,
    order.intendedSettlement,
  );
  if (before === "free" && after !== "free") {
    throw new RevisionRequiresPaymentError(order.orderId, state.totalCents);
  }
  if (before === "account" && after !== "account") {
    throw new RevisionFreesAccountOrderError(order.orderId);
  }
  // R2 (plan S2) : sur une commande carte, `deferPayment()` fait passer la
  // composition pour « au compte » ; les deux gardes ci-dessus restent jugées
  // sur elle, mais la ligne d'encaissement au compte ne suit jamais une carte.
  const onAccount = !isCardSettlement(order.paymentStatus, order.totalCents) && after === "account";
  const changes = changesOf(order, state);
  const serviceDay = dayOf(state.requestedDeliveryDate);
  return {
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    placedByUserId: order.placedByUserId,
    fromRevision: order.revision,
    toRevision: order.revision + 1,
    previousServiceDay: order.serviceDay,
    serviceDay,
    state,
    changes,
    totalBeforeCents: order.totalCents,
    totalAfterCents: state.totalCents,
    pretaxBeforeCents: order.pretaxCents,
    pretaxAfterCents: orderPretaxCents(state),
    routeChanged: changes.some((change) => ROUTE_CHANGES.has(change)),
    onAccount,
  };
}

/**
 * R6 : une modification qui ne change rien est refusée — elle ne crée pas de
 * révision vide.
 *
 * @throws {UnchangedOrderRevisionError} aucun changement.
 */
export function ensureChanged(revision: OrderRevisionToSave): void {
  if (revision.changes.length === 0) {
    throw new UnchangedOrderRevisionError(revision.orderId);
  }
}

/** R3 : le prix unitaire et le taux d'une ligne déjà présente ne bougent pas. */
function ensureFrozenPrices(previous: readonly OrderLineSnapshot[], state: OrderToPlace): void {
  const before = new Map(previous.map((line) => [line.sku, line]));
  for (const line of state.lines) {
    const kept = before.get(line.sku);
    if (
      kept !== undefined &&
      (kept.unitPriceMillicents !== line.unitPriceMillicents || kept.vatRate !== line.vatRate)
    ) {
      throw new FrozenLinePriceChangedError(line.sku);
    }
  }
}

/** R4 : le bon déjà imputé reste imputé en entier — sa restitution partielle n'existe pas. */
function ensureVoucherCovered(order: RevisableOrder, state: OrderToPlace): void {
  // Dans l'unité de la méthode : la valeur faciale TTC pour `exact_ht`.
  const served = state.voucherTtcCents ?? state.voucherDiscountCents;
  if (order.voucher !== null && served < order.voucher.appliedCents) {
    throw new RevisionBelowVoucherError(order.orderId, order.voucher.appliedCents);
  }
}

function changesOf(order: RevisableOrder, state: OrderToPlace): RevisionChange[] {
  const before = order.fulfillment;
  const candidates: readonly (readonly [RevisionChange, boolean])[] = [
    ["lines", !sameValue(linesKey(markedLinesOf(order)), linesKey(markedLinesOf(state)))],
    ["date", order.serviceDay !== dayOf(state.requestedDeliveryDate)],
    ["method", before.method !== state.fulfillmentMethod],
    [
      "pickup_point",
      !sameValue(before.pickupAddress?.siteId ?? null, state.pickupAddress?.siteId ?? null),
    ],
    ["delivery_address", !sameValue(before.deliveryAddress, state.deliveryAddress)],
    ["window", !sameValue(order.agreed.window.value, state.agreed.window.value)],
    ["contact", !sameValue(order.agreed.contact.value, state.agreed.contact.value)],
    ["signature", order.agreed.signatureRequired.value !== state.agreed.signatureRequired.value],
    ["note", order.note !== state.note],
    ["delivery_offered", order.deliveryOffered !== state.deliveryOffered],
  ];
  return candidates.filter(([, changed]) => changed).map(([change]) => change);
}

/**
 * La composition comparée : SKU, quantité, et options (« dont 2 tranchés ») —
 * changer les seules options d'une ligne est un changement des lignes
 * (`plan-options-de-commande.md`, § 3.3). Un article payé et offert y a deux
 * entrées, la payée d'abord des deux côtés : le tri est stable.
 */
function linesKey(lines: readonly Pick<OrderLineSnapshot, "sku" | "quantity" | "optionChoices">[]) {
  return lines
    .map(
      (line) =>
        [
          line.sku,
          line.quantity,
          line.optionChoices
            .map((option) => [option.group, option.choice, option.quantity] as const)
            .sort((a, b) => `${a[0]}\u0000${a[1]}`.localeCompare(`${b[0]}\u0000${b[1]}`)),
        ] as const,
    )
    .sort(([a], [b]) => a.localeCompare(b));
}

function dayOf(date: Date | null): string | null {
  return date === null ? null : date.toISOString().slice(0, 10);
}

/** Égalité de valeur, insensible à l'ordre des clés d'un objet (snapshot relu vs reçu). */
export function sameValue(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${canonical(inner)}`).join(",")}}`;
  }
  return value === undefined ? "undefined" : JSON.stringify(value);
}
