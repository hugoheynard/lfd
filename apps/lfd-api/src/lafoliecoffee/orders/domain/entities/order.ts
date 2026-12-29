import {
  ensureFulfillmentKeepsPromotion,
  revisedFulfillmentOf,
} from "../services/fulfillment-promotion.js";
import { ensureSlotKeepsPromotionHours } from "../services/slot-promotion-hours.js";
import {
  ensureShelfKeepsRoute,
  ensureSupplyFits,
  shelfSiteOf,
} from "../services/order-supply-rules.js";
import { ProductionPlanClosedError } from "../errors/production-plan-closed.error.js";
import { EntryOriginWithoutStaffError } from "../errors/entry-origin-errors.js";
import type {
  // Aliasé : `OrderFulfillmentInput` désigne déjà ici le mode + les adresses.
  // Deux « fulfillment » dans le même fichier finiraient par se confondre.
  OrderFulfillment as AgreedFulfillment,
  CartAdjustment,
  DeliveryVatMode,
  LateFeeAdjustment,
  OrderClientele,
  PaymentStatus,
  SettlementRegime,
} from "@lfd/contracts";

import { InvalidOrderPaymentError } from "../errors/order-errors.js";
import {
  OfferedSupplementWithoutValueError,
  SupplementNothingToBillError,
} from "../errors/supplement-order-errors.js";

import { ensureDraftable } from "./order-amount-guards.js";
import { draftedAmountsOf, type DraftedAmounts } from "./order-amounts.js";
import {
  appliedBasketDiscountsOf,
  basketTracesOf,
  type BasketDiscountTrace,
} from "./order-basket-discounts.js";
import {
  draftInputOf,
  type OrderPricingNotes,
  type PricedDraftInput,
} from "./order-priced-draft.js";
import {
  supplementDraftOf,
  type SupplementDraftInput,
  type SupplementOrigin,
} from "./order-supplement.js";
import { orderAmountsReadingOf, type OrderAmountsReading } from "./order-amounts-reading.js";
import { shelfClaimOf, type ShelfClaim } from "../services/shelf-circuit.js";
import { clienteleOf, normalizeFulfillment } from "./order-fulfillment.js";
import {
  ensureNoShortfallDecision,
  revisionOf,
  type RevisableOrder,
  type RevisionActor,
} from "../../revision/domain/entities/order-revision.js";
import {
  ensureSettlementExpected,
  type ExpectedSettlement,
  revisionSettlementOf,
  type RecomposedRevision,
} from "../../revision/domain/entities/revision-settlement.js";
import type {
  DraftOrderInput,
  OrderDiscountLabel,
  OrderFulfillmentInput,
  OrderPrincipal,
  OrderSalesTerms,
  OrderToPlace,
} from "./order-shapes.js";
import {
  effectiveFixedCancellation,
  fixedCancellationDeadlineOf,
  fixedCancellationOf,
  NOT_FIXED_CANCELLATION,
  type CancellationAnchorSource,
  type CustomerCancellationPolicy,
  type FixedCustomerCancellation,
} from "../../cancellation/domain/services/customer-cancellation-window.js";
import { offerMarkOf, settlementRegimeOf } from "../services/settlement-regime.js";
import type { FreeDelivery } from "../value-objects/free-delivery.js";
import {
  ensureGiftQuantity,
  giftSnapshotOf,
  type OrderGiftLine,
} from "../value-objects/gift-line.js";
import { GiftArticleAlreadyOrderedError } from "../errors/order-gift-errors.js";
import {
  budgetCommitmentFor,
  type PayerCommitmentTerms,
} from "../services/budget-commitment-rule.js";
import type {
  BudgetCommitment,
  EnteredBudgetCommitment,
} from "../value-objects/budget-commitment.js";
import type { ExternalOrderNumber } from "../value-objects/external-order-number.js";
import { externalOrderNumberFor } from "../services/external-order-number-rule.js";
import type { PromotionBuyerKind } from "../../../promotions/domain/promotion-targeting.js";
import type { OrderBuyerKind } from "../value-objects/order-buyer-kind.js";
import type { OrderLocale } from "../value-objects/order-locale.js";
import type { IntendedSettlement } from "../value-objects/intended-settlement.js";
import type { OutsideSettlement } from "../value-objects/outside-settlement.js";
import type { SettlementVenue } from "../value-objects/settlement-venue.js";
import type { ThirdPartySettlement } from "../value-objects/third-party-settlement.js";
import { BilledOutsideOrderOfferedError } from "../errors/event-order-errors.js";
import { ShopTillOrderShapeError } from "../errors/shop-till-order-errors.js";
import {
  InvoiceSeparationPayerOnQuoteError,
  SeparateInvoiceAtEntryRefusedError,
} from "../errors/invoice-separation-errors.js";
import type { SeparateInvoiceMark } from "./order-shapes.js";
import {
  OfferedDeliveryChargedError,
  OfferedDeliveryTooLateError,
} from "../errors/offered-delivery-errors.js";
import {
  isInHouseReason,
  type OrderOffer,
  type OrderOfferReason,
} from "../value-objects/order-offer.js";
import { offerAppliedTo, offerCarriedOn } from "./order-offered-amounts.js";
import { ensureShopTillPickup } from "../services/shop-till-rules.js";
import { placementVatMethodOf, type OrderVatMethod } from "../value-objects/order-vat-method.js";
import {
  AFTER_THE_FACT_SUPPLY,
  COUNTER_ENTRY,
  PLANNED_SUPPLY,
  supplyMarkOf,
  takenFromShelf,
  type OrderEntryOrigin,
  type OrderSupplyDecision,
  type OrderSupplyMark,
} from "../value-objects/order-supply.js";

export type {
  DraftOrderInput,
  OrderFulfillmentInput,
  OrderPrincipal,
  OrderSalesTerms,
  OrderToPlace,
  OrderVoucher,
} from "./order-shapes.js";

/** Décision de règlement : indécise (`null`), carte (intent), ou différée. */
type Payment = { readonly status: PaymentStatus; readonly intentId: string | null } | null;

/** Plan S1, R5 bis : ce que M1 admet — comme la commande, ou la baisse carte rendue. */
const M1_SETTLEMENTS: ReadonlySet<ExpectedSettlement> = new Set<ExpectedSettlement>([
  "same_settlement",
  "card_refund",
]);
/** Plan S2, §2.4 : la hausse payée n'admet que son complément. */
const COMPLEMENT_ONLY: ReadonlySet<ExpectedSettlement> = new Set<ExpectedSettlement>([
  "card_complement",
]);

/**
 * **Commande** (agrégat racine). Elle possède son **argent** : sous-total, TVA
 * (via le moteur `vat`) et total TTC sont calculés ici, pas dans le handler. La
 * passation est un cycle : `draft()` fige lignes + acheminement et calcule les
 * montants ; puis on décide le règlement — `payByCard(intent)` (total > 0) ou
 * `deferPayment()`. `toPersistence()` refuse une commande dont le règlement n'est
 * pas décidé (pas de commande fantôme).
 */
export class Order {
  private payment: Payment = null;
  private offPlan = false;
  private customerCancellation: FixedCustomerCancellation = NOT_FIXED_CANCELLATION;
  private customerCancellableUntil: Date | null = null;
  private budgetCommitment: BudgetCommitment | null = null;
  private externalOrderNumberValue: ExternalOrderNumber | null = null;
  private separateInvoiceMark: SeparateInvoiceMark | null = null;
  // Posés par `settleOutsideUs` seulement, à la passation ; `null` sinon.
  private settlementVenueValue: SettlementVenue | null = null;
  private thirdPartyValue: ThirdPartySettlement | null = null;
  // Posé par `intendSettlement` à la passation ; `null` sinon.
  private intendedSettlementValue: IntendedSettlement | null = null;
  // Posé par `offerDelivery` seulement — la commande issue d'un reliquat.
  private deliveryOfferedValue = false;
  // Posé par `compose` quand la saisie a établi un public des promotions ; `null` sinon.
  private promotionBuyerKindValue: PromotionBuyerKind | null = null;
  // À part des lignes chiffrées (`drafted.lines`) : aucun montant ne la voit.
  private giftValue: OrderGiftLine | null = null;
  private constructor(
    private readonly companyId: string | null,
    private readonly billedCompanyIdValue: string | null,
    private readonly principal: OrderPrincipal | null,
    private readonly placedByUserId: string,
    private readonly placedByStaffId: string | null,
    private readonly buyerKind: OrderBuyerKind,
    private readonly fulfillment: OrderFulfillmentInput,
    private readonly agreed: AgreedFulfillment,
    private readonly requestedDeliveryDate: Date | null,
    private readonly note: string,
    private readonly catalogVersionId: string | null,
    private readonly drafted: DraftedAmounts,
    private readonly discountAdjustment: CartAdjustment | null,
    private readonly discountLabel: OrderDiscountLabel | null,
    private readonly discountPromotionId: string | null,
    private readonly basketTraces: readonly BasketDiscountTrace[],
    private readonly deliveryFeeAdjustment: CartAdjustment | null,
    private readonly freeDelivery: FreeDelivery | null,
    private readonly lateFeeCents: number,
    private readonly lateFeeAdjustment: LateFeeAdjustment | null,
    private readonly deliveryVatMode: DeliveryVatMode,
    private readonly voucher: { readonly id: string; readonly appliedCents: number } | null,
    private readonly salesTerms: OrderSalesTerms,
    private readonly locale: OrderLocale | null,
    private readonly supplyMark: OrderSupplyMark,
    private readonly pricingNotesValue: OrderPricingNotes,
    private readonly offerValue: OrderOffer | null,
  ) {}

  /**
   * Compose une commande qu'on PASSE : valide, fige les lignes et calcule tous
   * les montants. La méthode de TVA se décide ici, une fois, sur l'absence de
   * société (`placementVatMethodOf`) ; ensuite elle se relit (`recompose`).
   *
   * `supply` dit d'où vient la marchandise (plan du jour J, §11.1) ; décidée
   * par l'appelant, jamais par le client, et figée ici. Sans elle : `planned`,
   * le comportement d'avant la marque. `entryOrigin` dit d'où vient la saisie
   * de l'équipe (Hugo, 2026-11-04) ; `null` pour le client lui-même.
   *
   * @throws {EntryOriginWithoutStaffError} une origine de saisie sans équipe.
   * @throws {ShelfOrderNotPickupError} une livraison sur stock sans la porte de l'équipe.
   * @throws {ShelfDeliveryWithoutDepartureError} une livraison sur stock sans point de départ.
   * @throws {ShelfOrderNotTodayError} une commande sur stock qui ne vise pas aujourd'hui.
   */
  static draft(
    request: PricedDraftInput,
    supply: OrderSupplyDecision = PLANNED_SUPPLY,
    entryOrigin: OrderEntryOrigin | null = null,
  ): Order {
    if (entryOrigin !== null && request.placedByStaffId === null) {
      throw new EntryOriginWithoutStaffError();
    }
    const vatMethod = placementVatMethodOf(request.companyId);
    // Le prix du panier d'abord, comme la composition le faisait avant
    // l'agrégat : l'ordre des refus ne bouge pas (lot L1a).
    const { input, notes } = draftInputOf(request, vatMethod);
    ensureSupplyFits(supply, input.fulfillment, input.requestedDeliveryDate, input.placedByStaffId);
    const shelfSiteId = shelfSiteOf(supply, input.fulfillment);
    return Order.compose(input, vatMethod, supplyMarkOf(supply, entryOrigin, shelfSiteId), notes);
  }

  /**
   * **Un complément constaté après coup** (`le-pointage-et-les-rattrapages.md`) : un article livré en plus, jamais saisi, facturé par une
   * petite commande à part. La SEULE fabrique qui pose `after_the_fact` —
   * `draft` ne peut pas la recevoir.
   *
   * L'identité est recopiée de l'origine (`supplementDraftOf`), jamais relue
   * au présent ; l'agrégat chiffre lui-même le panier chargé au jour de la
   * passation de l'origine. Puis les invariants du complément : le port offert
   * (aucun port facturé), le règlement différé, l'engagement budgétaire de
   * l'origine, et un total strictement positif — sauf quand il ne porte qu'un cadeau
   * (`plan-une-seule-bouteille.md`) : une commande à zéro, au compte comme son origine.
   *
   * @throws {SupplementWithoutStaffError} @throws {SupplementWithoutDayError}
   * @throws {OfferedDeliveryChargedError} le panier facture un port.
   * @throws {SupplementNothingToBillError} le total est nul.
   */
  static supplement(input: SupplementDraftInput, origin: SupplementOrigin): Order {
    const order = Order.composeSupplement(supplementDraftOf(input, origin), origin);
    // Le complément d'un bon au compte est au compte, comme son origine.
    order.intendSettlement("account");
    order.deferPayment();
    if (order.totalCents <= 0 && !order.carriesOnlyGift) {
      throw new SupplementNothingToBillError();
    }
    return order;
  }

  /**
   * **Le complément d'une commande offerte ou interne**
   * (`commandes-a-zero-et-offertes.md`, § 5) : ce qui est parti en plus
   * est offert comme son origine. Même composition que {@link supplement}
   * — l'identité recopiée, le panier au jour de la passation de l'origine, le
   * port offert —, puis l'offre de l'origine (sa nature, son texte, son choix
   * de prévenir), appliquée comme à la passation : la valeur offerte du
   * complément est ce qu'il aurait coûté, son total est nul
   * (`orders_offer_together` tient les colonnes ensemble). Aucun règlement
   * voulu : rien ne se facture.
   *
   * @throws {SupplementWithoutStaffError} @throws {SupplementWithoutDayError}
   * @throws {OfferedDeliveryChargedError} le panier facture un port.
   * @throws {OfferedSupplementWithoutValueError} le complément ne vaut rien.
   */
  static offeredSupplement(
    input: SupplementDraftInput,
    origin: SupplementOrigin,
    offer: OrderOfferReason,
  ): Order {
    const order = Order.composeSupplement({ ...supplementDraftOf(input, origin), offer }, origin);
    order.deferPayment();
    if ((order.offerValue?.value.totalCents ?? 0) <= 0 && !order.carriesOnlyGift) {
      throw new OfferedSupplementWithoutValueError();
    }
    return order;
  }

  /** Rien de payé, un cadeau seul : il n'y a rien à facturer, et c'est ce qu'elle dit. */
  private get carriesOnlyGift(): boolean {
    return this.giftValue !== null && this.drafted.lines.length === 0;
  }

  /** La composition commune des deux compléments, jusqu'au port offert compris. */
  private static composeSupplement(request: PricedDraftInput, origin: SupplementOrigin): Order {
    const vatMethod = placementVatMethodOf(request.companyId);
    const { input: drafted, notes } = draftInputOf(request, vatMethod);
    ensureSupplyFits(
      AFTER_THE_FACT_SUPPLY,
      drafted.fulfillment,
      drafted.requestedDeliveryDate,
      drafted.placedByStaffId,
    );
    const order = Order.compose(
      drafted,
      vatMethod,
      supplyMarkOf(AFTER_THE_FACT_SUPPLY, null),
      notes,
    );
    order.budgetCommitment = origin.budgetCommitment;
    order.externalOrderNumberValue = origin.externalOrderNumber;
    order.shareSeparateInvoice(origin.separateInvoiceOrderId ?? null);
    order.offerDelivery();
    return order;
  }

  /**
   * Ce que le chiffrage de cette composition a dit en plus des montants
   * (promotions écartées au-delà de cinq). Jamais persisté : il ne vaut que
   * pour l'appelant qui vient de composer.
   */
  pricingNotes(): OrderPricingNotes {
    return this.pricingNotesValue;
  }

  /**
   * La composition, pour une méthode DONNÉE — décidée par `draft`, relue sur
   * la commande par `recompose`. Les montants de `input` sont dans l'unité de
   * la méthode (HT pour `line_ht`, TTC pour `exact_ht`).
   */
  private static compose(
    input: DraftOrderInput,
    vatMethod: OrderVatMethod,
    supply: OrderSupplyMark,
    notes: OrderPricingNotes,
  ): Order {
    ensureDraftable(input);
    const fulfillment = normalizeFulfillment(input.fulfillment, input.companyId);
    const { amounts, offer } = offerAppliedTo(
      draftedAmountsOf(input, fulfillment, vatMethod),
      input,
    );
    const order = new Order(
      input.companyId,
      input.billedCompanyId,
      input.principal,
      input.placedByUserId,
      input.placedByStaffId,
      input.buyerKind,
      fulfillment,
      input.agreed,
      input.requestedDeliveryDate,
      input.note,
      input.catalogVersionId,
      amounts,
      input.discountAdjustment,
      input.discountLabel ?? null,
      input.discountPromotionId ?? null,
      basketTracesOf(input),
      input.deliveryFeeAdjustment,
      input.freeDelivery,
      input.lateFeeCents,
      input.lateFeeAdjustment,
      input.deliveryVatMode,
      input.voucher === null
        ? null
        : { id: input.voucher.id, appliedCents: amounts.voucherDiscountCents },
      input.salesTerms,
      input.locale,
      supply,
      notes,
      offer,
    );
    order.promotionBuyerKindValue = input.promotionBuyerKind ?? null;
    if (input.gift != null) {
      order.addGift(input.gift);
    }
    return order;
  }

  /**
   * **Une révision de la commande** (voir `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification ») :
   * la nouvelle composition se calcule EXACTEMENT comme à la passation
   * (`draft`), garde le règlement de la commande (au compte, gratuit, ou une
   * carte encaissée qui baisse ou reste égale — plan S1), puis se juge contre la révision qu'elle corrige : prix
   * figés tenus (R3), bon imputé couvert (R4), au moins un changement (R6).
   *
   * @throws {CardOrderNotRevisableError} carte, ni comme la commande ni rendue, avec la raison du tri (R2 bis).
   * @throws {ShortfallDecidedRevisionError} son départ incomplet est décidé (E6b).
   * @throws {UnchangedOrderRevisionError} la modification ne change rien.
   * @throws {FulfillmentChangeAltersPromotionError} le nouvel acheminement sort de la cible figée d'une remise (L9).
   * @throws {ShelfOrderRouteChangeError} une commande sur stock changerait de mode, de journée ou de point.
   */
  static revise(
    current: RevisableOrder,
    input: PricedDraftInput,
    by: RevisionActor["kind"] = "customer",
    offersDelivery = false,
  ): RecomposedRevision {
    // M1 (plan S1, R5 bis) : comme la commande, ou une baisse carte rendue —
    // le règlement remonte jusqu'au handler, seule source du montant à rendre.
    // Une hausse carte passe par un projet de complément. `by` ne change que
    // la raison d'un refus (plan S2, R15 : l'équipe n'augmente pas une carte).
    return ensureSettlementExpected(
      current,
      Order.recompose(current, input, offersDelivery),
      M1_SETTLEMENTS,
      by,
    );
  }

  /**
   * **Une hausse payée par un complément** (plan S2, §2.4) : la même
   * recomposition, qui n'admet QUE `card_complement` — rendu avec son
   * complément. Le client seul (R15).
   *
   * @throws {CardOrderNotRevisableError} carte pas encore encaissée, déjà rendue, ou l'équipe.
   * @throws {CardIncreaseNotApplicableError} pas de complément à payer (pas de carte, baisse, total égal).
   */
  static reviseWithComplement(
    current: RevisableOrder,
    input: PricedDraftInput,
    by: RevisionActor["kind"],
  ): RecomposedRevision {
    return ensureSettlementExpected(current, Order.recompose(current, input), COMPLEMENT_ONLY, by);
  }

  /**
   * La même recomposition, sans exiger de changement ni lever sur le
   * règlement : elle rend la révision ET son règlement (plan S2, R2 bis) — le
   * tri se fait sur le nouveau total, après la composition, jamais avant.
   */
  static recompose(
    current: RevisableOrder,
    request: PricedDraftInput,
    // L'équipe offre la livraison par cette révision (Hugo, 2026-12-29).
    offersDelivery = false,
  ): RecomposedRevision {
    // Chiffrée dans la méthode RELUE sur la commande (plan du centime, § 5).
    const { input, notes } = draftInputOf(request, current.vatMethod);
    ensureNoShortfallDecision(current);
    // L9 avant les gardes de montant : une remise emportée hors de sa cible
    // se refuse en nommant la promotion (plan des remises acquises, § 10.2).
    const revisedFulfillment = revisedFulfillmentOf(input);
    // Une commande sur stock garde son acheminement (plan du jour J, §13).
    ensureShelfKeepsRoute(current, revisedFulfillment);
    ensureFulfillmentKeepsPromotion(current, revisedFulfillment);
    // Le créneau, contre les heures figées d'une promotion « au retrait ».
    ensureSlotKeepsPromotionHours(current, revisedFulfillment);
    // La marque se relit sur la commande : elle n'a aucun setter. L'offre
    // aussi : une modification ne change pas qui paie.
    const revised = Order.compose(
      offerCarriedOn(current, input),
      current.vatMethod,
      {
        supply: current.supply,
        entryShortcut: current.entryShortcut,
        entryOrigin: current.entryOrigin,
        shelfSiteId: current.shelfSiteId,
      },
      notes,
    );
    revised.carryCustomerCancellation(
      effectiveFixedCancellation(current.customerCancellation, current.customerCancellableUntil, {
        serviceDay: current.serviceDay,
        windowStart: current.agreed.window.value?.start ?? null,
      }),
    );
    // Le port offert est une propriété de la commande (décision 14 du plan du
    // reliquat) : la recomposition le rejuge, et la base refuse de le retirer.
    if (current.deliveryOffered || offersDelivery) {
      revised.offerDelivery();
    }
    // Le règlement de la commande n'est jamais réécrit par la révision
    // (`revisions.save` n'écrit aucune colonne de paiement) : `deferPayment`
    // ne sert qu'à composer, et `revisionOf` ne lit plus `onAccount` sur lui
    // pour une carte (R2).
    revised.deferPayment();
    const revision = { ...revisionOf(current, revised.toPersistence()), pricingNotes: notes };
    return { revision, settlement: revisionSettlementOf(current, revision.totalAfterCents) };
  }

  /**
   * Le payeur copié à la passation — celui dont les termes décident du
   * règlement au compte (T44), et que tout lecteur de l'argent lit ensuite.
   */
  get billedCompanyId(): string | null {
    return this.billedCompanyIdValue;
  }

  /**
   * Une commande interne d'un de nos restaurants : l'offre que la composition
   * a posée parce que le payeur est maison.
   */
  get isInHouse(): boolean {
    return isInHouseReason(this.offerValue?.reason);
  }

  /** Le motif et la valeur d'une commande offerte, `null` sinon. */

  get offer(): OrderOffer | null {
    return this.offerValue;
  }

  /** Qui commande : `pro` avec une société, `public` sinon. */
  get clientele(): OrderClientele {
    return clienteleOf(this.companyId);
  }

  /** Total **TTC** à encaisser — la source pour dimensionner l'intention Stripe. */
  get totalCents(): number {
    return this.drafted.totalCents;
  }

  /** La part du bon réellement imputée, HT — `0` sans bon. La colonne `voucher_discount_cents`. */
  get voucherDiscountCents(): number {
    return this.voucher?.appliedCents ?? 0;
  }

  /**
   * **Ce que le bon a servi, en valeur faciale** — l'unité du registre de
   * fidélité (`appliedCents`, plan du centime § 5 R6, § 10 Q2) : TTC pour une
   * commande `exact_ht`, HT pour `line_ht`. Ce que le reliquat retranche.
   */
  get voucherFaceCents(): number {
    if (this.voucher === null) {
      return 0;
    }
    return this.drafted.ttcTerms?.voucherCents ?? this.voucher.appliedCents;
  }

  /**
   * L'assiette des points telle que la fidélité la crédite — sous-total,
   * remise et part du bon, tous trois hors taxe et tels qu'ils seront écrits.
   * Lue par la passation sans compte pour dire ce qu'un compte aurait rapporté.
   */
  get earningAmounts(): {
    readonly subtotalCents: number;
    readonly discountCents: number;
    readonly voucherDiscountCents: number;
  } {
    return {
      subtotalCents: this.drafted.subtotalCents,
      discountCents: this.drafted.discountCents,
      voucherDiscountCents: this.voucherDiscountCents,
    };
  }

  /**
   * **Les montants de la commande composée, sans rien décider** (plan
   * `documentation/commandes/passation/commande-passee-par-l-equipe.md`, § 8) : ce que
   * l'estimation de la saisie rend. Les valeurs mêmes de `toPersistence()`,
   * sans exiger de règlement décidé — un devis n'en décide aucun.
   */
  amounts(): OrderAmountsReading {
    return orderAmountsReadingOf({
      drafted: this.drafted,
      basketTraces: this.basketTraces,
      lateFeeCents: this.lateFeeCents,
      lateFeeAdjustment: this.lateFeeAdjustment,
      voucherDiscountCents: this.voucherDiscountCents,
    });
  }

  /**
   * Ce qu'elle prend à la vitrine de son point, ou `null` si elle est
   * fabriquée — lu sans règlement décidé, pour que l'estimation juge le reste
   * par la même prise que la passation sous verrou (lot P2).
   */
  get shelfClaim(): ShelfClaim | null {
    return shelfClaimOf(
      {
        companyId: this.companyId,
        supply: this.supplyMark.supply,
        shelfSiteId: this.supplyMark.shelfSiteId,
        requestedDeliveryDate: this.requestedDeliveryDate,
        pickupAddress: this.fulfillment.pickupAddress,
        lines: this.drafted.lines,
      },
      this.supplyMark.entryOrigin !== null,
    );
  }

  /**
   * **L'engagement budgétaire du payeur** (E2′), jugé à la PASSATION — jamais
   * dans `draft`, que l'estimation de la saisie partage : un devis sans
   * numéro garde ses totaux. Les trois passations l'appellent, avec ce que
   * le payeur exige (`billedCompanyId`).
   *
   * @throws voir {@link budgetCommitmentFor}.
   */
  commitBudget(entered: EnteredBudgetCommitment | null, terms: PayerCommitmentTerms): void {
    this.budgetCommitment = budgetCommitmentFor(entered, terms);
  }

  /**
   * **La référence de commande donnée par le client** (§ 2), jugée à la
   * PASSATION, comme l'engagement : l'estimation ne la lit pas. Vide, la
   * commande n'en porte pas ; posée, elle demande le réglage coché pour la
   * société qui commande.
   *
   * @param accepted le réglage de la société de la commande ; `false` sans société.
   * @throws voir {@link externalOrderNumberFor}.
   */
  takeExternalOrderNumber(entered: string | null | undefined, accepted: boolean): void {
    this.externalOrderNumberValue = externalOrderNumberFor(entered, accepted);
  }

  /**
   * **La référence de la commande d'origine**, reprise par une commande qui
   * en naît (§ 2 — le reliquat transformé) : le client l'a déjà donnée, le
   * réglage n'est pas rejugé. Sans quoi la commande née d'ORD-1042 tomberait
   * « sans référence » sur la page de correspondance de la facture.
   */
  inheritExternalOrderNumber(origin: ExternalOrderNumber | null): void {
    this.externalOrderNumberValue = origin;
  }

  /** La référence que la commande porte, `null` sans référence. */
  get externalOrderNumber(): ExternalOrderNumber | null {
    return this.externalOrderNumberValue;
  }

  /**
   * **« Facturer à part »**, demandé à la PASSATION : la commande fera sa
   * propre facture à la clôture de son payeur. Les refus sont ceux du geste
   * sur une commande passée (`OrderInvoiceSeparation`).
   *
   * @param onAccount le règlement choisi est au compte.
   * @throws {SeparateInvoiceAtEntryRefusedError} pas au compte d'une société, ou payeur maison.
   * @throws {InvoiceSeparationPayerOnQuoteError} le payeur est sur devis de période.
   */
  separateInvoice(onAccount: boolean, terms: PayerCommitmentTerms): void {
    if (this.isInHouse) {
      throw new SeparateInvoiceAtEntryRefusedError("in_house");
    }
    if (!onAccount || this.companyId === null) {
      throw new SeparateInvoiceAtEntryRefusedError("not_on_account");
    }
    if (terms.kind === "public" && terms.timing === "on_period_quote") {
      throw new InvoiceSeparationPayerOnQuoteError();
    }
    this.separateInvoiceMark = { kind: "own" };
  }

  /**
   * **La facture à part de l'origine**, reprise par la commande née de son
   * reliquat : à la même clôture elles font une facture, à une clôture suivante
   * le reliquat fait la sienne. Réglée autrement qu'au compte, elle n'a pas de
   * facture de période : rien n'est repris.
   */
  inheritSeparateInvoice(originMark: string | null, onAccount: boolean): void {
    if (onAccount && this.offerValue === null) {
      this.shareSeparateInvoice(originMark);
    }
  }

  /** Elle fera sa propre facture à la clôture de son payeur. */
  get isInvoicedSeparately(): boolean {
    return this.separateInvoiceMark?.kind === "own";
  }

  private shareSeparateInvoice(originMark: string | null): void {
    this.separateInvoiceMark = originMark === null ? null : { kind: "with", orderId: originMark };
  }

  /** Règlement **carte** : rattache l'intention Stripe. Refuse un total nul. */
  payByCard(paymentIntentId: string): void {
    if (this.drafted.totalCents <= 0) {
      throw new InvalidOrderPaymentError("Une carte ne peut régler un total nul.");
    }
    this.payment = { status: "pending", intentId: paymentIntentId };
  }

  /**
   * Règlement **hors de chez nous** : rien n'est attendu chez nous
   * (`not_required`), et le lieu dit où l'argent est pris — à la caisse de la
   * boutique au retrait, déjà à la caisse de la boutique, ou par une
   * application tierce (`commande-particulier-reglee-en-boutique.md`, § 8.1–8.2).
   * Seulement pour un particulier, saisi par l'équipe au comptoir, et en
   * retrait quand l'argent s'y prend — image des CHECK `orders_shop_till_shape` et
   * `orders_third_party_shape` — et seulement tant que le règlement n'est pas
   * décidé : la base fige ensuite le lieu et l'application.
   *
   * @throws {ShopTillOrderShapeError} société, saisie hors comptoir, ou règlement déjà décidé.
   * @throws {ShopTillOrderNotPickupError} une livraison, à payer au retrait.
   * @throws {BilledOutsideOrderOfferedError} offerte, et facturée hors de l'application.
   */
  settleOutsideUs(settlement: OutsideSettlement): void {
    if (
      this.payment !== null ||
      this.companyId !== null ||
      this.placedByStaffId === null ||
      this.supplyMark.entryOrigin !== COUNTER_ENTRY
    ) {
      throw new ShopTillOrderShapeError();
    }
    ensureShopTillPickup(this.fulfillment.method, settlement.venue);
    if (settlement.venue === "billed_outside" && this.offerValue !== null) {
      throw new BilledOutsideOrderOfferedError();
    }
    this.payment = { status: "not_required", intentId: null };
    this.settlementVenueValue = settlement.venue;
    this.thirdPartyValue = settlement.venue === "third_party_app" ? settlement.app : null;
  }

  /**
   * **Ajoute la ligne offerte** (`plan-cadeaux-de-commande.md`, C5), une fois la
   * commande composée : les gardes et les montants ont jugé ce que le client a
   * demandé, et rien de ce qu'il paie ne bouge.
   *
   * Rangée à part, elle peut offrir un article que le client paie aussi, à la pièce
   * (`plan-une-seule-bouteille.md`, § 3). Rangée parmi les lignes, jamais : une
   * commande n'y a qu'une ligne par article.
   *
   * @throws {InvalidOrderLineError} une quantité qui n'est pas un entier positif.
   * @throws {GiftArticleAlreadyOrderedError} l'article est commandé, et le cadeau ne
   *   peut pas s'y ajouter.
   */
  addGift(gift: OrderGiftLine): void {
    ensureGiftQuantity(gift);
    const ordered = this.drafted.lines.find((line) => line.sku === gift.sku);
    if (ordered !== undefined && (gift.apart !== true || ordered.saleUnit === "weight")) {
      throw new GiftArticleAlreadyOrderedError(gift.sku);
    }
    this.giftValue = gift;
  }

  /** La ligne offerte, ou `null`. */
  get gift(): OrderGiftLine | null {
    return this.giftValue;
  }

  /**
   * **Le port offert** d'une commande issue d'un reliquat (`documentation/commandes/reliquat/reliquat.md`,
   * § 6.6, décisions 7, 14 et 16) : posé à la composition, retrait compris, et figé
   * — la base en refuse toute modification après la passation. La composition
   * l'a déjà rendu nul en forçant le seuil du franco à 0 ; l'agrégat vérifie
   * qu'aucun port n'est facturé, HT comme TTC, image du CHECK
   * `orders_delivery_offered_waives_fee`.
   *
   * @throws {OfferedDeliveryTooLateError} le règlement est déjà décidé.
   * @throws {OfferedDeliveryChargedError} la composition facture un port.
   */
  offerDelivery(): void {
    if (this.payment !== null) {
      throw new OfferedDeliveryTooLateError();
    }
    const charged = Math.max(
      this.drafted.deliveryFeeCents,
      this.drafted.ttcTerms?.deliveryFeeCents ?? 0,
    );
    if (charged !== 0) {
      throw new OfferedDeliveryChargedError(charged);
    }
    this.deliveryOfferedValue = true;
  }

  /** Le port est offert sur cette commande (cf. {@link offerDelivery}). */
  get deliveryOffered(): boolean {
    return this.deliveryOfferedValue;
  }

  /**
   * **Le règlement voulu**, décidé à la passation avant le paiement : au
   * compte ou par carte. Une commande à zéro voulue au compte reste une vente
   * au compte (`settlementRegimeOf`).
   *
   * @throws {InvalidOrderPaymentError} le règlement est déjà décidé.
   */
  intendSettlement(intended: IntendedSettlement): void {
    if (this.payment !== null) {
      throw new InvalidOrderPaymentError(
        "Le règlement voulu se décide avant le règlement de la commande.",
      );
    }
    this.intendedSettlementValue = intended;
  }

  /** Règlement **différé** (terme d'entreprise) ou gratuit : rien à encaisser. */
  deferPayment(): void {
    this.payment = { status: "not_required", intentId: null };
  }

  /**
   * Le régime de règlement décidé — la même dérivation que le lecteur
   * (`settlementRegimeOf`) : la réponse de passation et la vue relue disent le
   * même régime (F5). Refuse, comme `toPersistence`, un règlement non décidé.
   */
  get settlementRegime(): SettlementRegime {
    if (this.payment === null) {
      throw new InvalidOrderPaymentError("Le règlement de la commande n'est pas décidé.");
    }
    return settlementRegimeOf(
      this.payment.status,
      this.drafted.totalCents,
      this.settlementVenueValue,
      this.offerValue === null ? false : offerMarkOf(this.offerValue.reason.nature),
      this.intendedSettlementValue,
    );
  }

  /**
   * Où le règlement se fera hors de chez nous, `null` s'il se fait chez nous
   * (carte, compte) ou s'il n'y a rien à régler. Lu par la persistance ; figé
   * à la passation.
   */
  get settlementVenue(): SettlementVenue | null {
    return this.settlementVenueValue;
  }

  /** L'application tierce qui a encaissé, `null` hors `third_party_app`. Figée à la passation. */
  get thirdPartySettlement(): ThirdPartySettlement | null {
    return this.thirdPartyValue;
  }

  /** Prise sur la vitrine (`shelf`) — lu avant que le règlement soit décidé (Q7, lot L4). */
  get isFromShelf(): boolean {
    return takenFromShelf(this.supplyMark.supply);
  }

  /**
   * **Reçue pour une journée dont le plan est déjà arrêté** (lot O3,
   * `plan-reglages-commandes.md` §8.3, Hugo 2026-10-14). Seule l'équipe le
   * peut : un client est refusé, il n'existe pas de chemin pour lui.
   *
   * @throws {ProductionPlanClosedError} la commande n'est pas une saisie de l'équipe.
   */
  receiveOffPlan(fulfillmentDate: string): void {
    if (this.placedByStaffId === null) {
      throw new ProductionPlanClosedError(fulfillmentDate);
    }
    this.offPlan = true;
  }

  /**
   * **Le délai d'annulation du particulier, figé à sa passation** (Hugo,
   * 2026-10-26) : les CGV promettent le délai rappelé avant la validation,
   * donc le réglage d'aujourd'hui, pas celui du jour où il annulera. Le délai
   * LUI-MÊME est figé — y compris « sans délai » —, et l'instant limite en
   * découle par la règle même du refus P2 (`customerCancellationDeadlineOf`).
   *
   * Une commande de société reste non figée : un pro annule jusqu'à l'arrêt
   * du plan, et n'a pas de délai réglable.
   */
  fixCustomerCancellationDeadline(policy: CustomerCancellationPolicy): void {
    this.carryCustomerCancellation(
      this.companyId === null ? fixedCancellationOf(policy) : NOT_FIXED_CANCELLATION,
    );
  }

  /**
   * Le délai figé, reporté sur une recomposition : une révision du jour ou du
   * créneau recalcule l'instant avec le délai d'ORIGINE, jamais avec le
   * réglage du jour (Hugo, 2026-10-26).
   */
  private carryCustomerCancellation(fixed: FixedCustomerCancellation): void {
    this.customerCancellation = fixed;
    this.customerCancellableUntil = fixedCancellationDeadlineOf(fixed, this.anchorSource());
  }

  private anchorSource(): CancellationAnchorSource {
    return {
      // `@db.Date` composé à minuit UTC : le jour se relit tel quel.
      serviceDay: this.requestedDeliveryDate?.toISOString().slice(0, 10) ?? null,
      windowStart: this.agreed.window.value?.start ?? null,
    };
  }

  /** Sérialise pour l'adaptateur — refuse une commande au règlement non décidé. */
  toPersistence(): OrderToPlace {
    if (this.payment === null) {
      throw new InvalidOrderPaymentError("Le règlement de la commande n'est pas décidé.");
    }
    return {
      companyId: this.companyId,
      billedCompanyId: this.billedCompanyIdValue,
      principalCompanyId: this.principal?.companyId ?? null,
      budgetCommitmentNumber: nullIfEmpty(this.budgetCommitment?.number),
      budgetCommitmentServiceCode: nullIfEmpty(this.budgetCommitment?.serviceCode),
      externalOrderNumber: this.externalOrderNumberValue?.value ?? null,
      ...(this.separateInvoiceMark === null ? {} : { separateInvoice: this.separateInvoiceMark }),
      principalSeesAmount: this.principal?.seesAmount ?? null,
      clientele: this.clientele,
      placedByUserId: this.placedByUserId,
      placedByStaffId: this.placedByStaffId,
      buyerKind: this.buyerKind,
      promotionBuyerKind: this.promotionBuyerKindValue,
      placedOffPlan: this.offPlan,
      supply: this.supplyMark.supply,
      shelfSiteId: this.supplyMark.shelfSiteId,
      entryShortcut: this.supplyMark.entryShortcut,
      entryOrigin: this.supplyMark.entryOrigin,
      customerCancellation: this.customerCancellation,
      customerCancellableUntil: this.customerCancellableUntil,
      fulfillmentMethod: this.fulfillment.method,
      deliveryZoneId: this.fulfillment.deliveryZoneId,
      deliveryAddress: this.fulfillment.deliveryAddress,
      deliveryAddressId: this.fulfillment.deliveryAddressId,
      pickupAddress: this.fulfillment.pickupAddress,
      agreed: this.agreed,
      requestedDeliveryDate: this.requestedDeliveryDate,
      note: this.note,
      catalogVersionId: this.catalogVersionId,
      vatMethod: this.drafted.vatMethod,
      subtotalCents: this.drafted.subtotalCents,
      discountCents: this.drafted.discountCents,
      discountTtcCents: this.drafted.ttcTerms?.discountCents ?? null,
      discountAdjustment: this.discountAdjustment,
      discountLabel: this.discountLabel,
      discountPromotionId: this.discountPromotionId,
      basketDiscounts: appliedBasketDiscountsOf(this.drafted.basketSteps, this.basketTraces),
      deliveryFeeCents: this.drafted.deliveryFeeCents,
      deliveryFeeTtcCents: this.drafted.ttcTerms?.deliveryFeeCents ?? null,
      deliveryFeeAdjustment: this.deliveryFeeAdjustment,
      freeDelivery: this.freeDelivery,
      lateFeeCents: this.lateFeeCents,
      lateFeeAdjustment: this.lateFeeAdjustment,
      deliveryVatMode: this.deliveryVatMode,
      voucherDiscountCents: this.voucherDiscountCents,
      voucherTtcCents: this.drafted.ttcTerms?.voucherCents ?? null,
      loyaltyVoucherId: this.voucher?.id ?? null,
      vatCents: this.drafted.vatCents,
      vatShares: this.drafted.vatShares,
      ttcByRate: this.drafted.ttcByRate,
      totalCents: this.drafted.totalCents,
      offer: this.offerValue,
      paymentStatus: this.payment.status,
      settlementVenue: this.settlementVenueValue,
      thirdPartyAppId: this.thirdPartyValue?.appId ?? null,
      thirdPartyAppName: this.thirdPartyValue?.appName ?? null,
      thirdPartyOrderReference: this.thirdPartyValue?.orderReference ?? null,
      intendedSettlement: this.intendedSettlementValue,
      deliveryOffered: this.deliveryOfferedValue,
      stripePaymentIntentId: this.payment.intentId,
      salesTerms: this.salesTerms,
      locale: this.locale?.code ?? null,
      ...this.writtenLines(),
    };
  }

  /**
   * Les lignes et le cadeau, chacun où il s'écrit. Parmi les lignes, l'offerte est
   * en DERNIER : les couvertures de remise citent les lignes chiffrées par leur rang.
   */
  private writtenLines(): Pick<OrderToPlace, "lines" | "gift"> {
    const gift = this.giftValue;
    const lines = this.drafted.lines.map((line) => line.toSnapshot());
    if (gift === null) {
      return { lines };
    }
    return gift.apart === true
      ? { lines, gift }
      : { lines: [...lines, giftSnapshotOf(gift, this.clientele)] };
  }
}

/** Une colonne nullable : rien ou la chaîne vide s'écrit NULL. */
function nullIfEmpty(value: string | undefined): string | null {
  return value === undefined || value === "" ? null : value;
}
