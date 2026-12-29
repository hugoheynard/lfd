import {
  giftOf,
  withoutGifts,
  type OrderGiftLine,
} from "../../../domain/value-objects/gift-line.js";
import { NO_ORDER_GIFTS, OrderGiftRevising } from "../../../domain/ports/order-gifts.js";
import type { CustomerAudience, DeliveryRequester } from "@lfd/contracts";
import type { Instant } from "../../../../../platform/context/request-context.js";
import { promotionBuyerKindOf } from "../../../domain/value-objects/order-promotion-buyer-kind.js";
import { Injectable, Logger } from "@nestjs/common";

import { sameDayDoorOf } from "../../../../order-cutoffs/domain/same-day-doors.js";
import { Order } from "../../../domain/entities/order.js";
import type { PricedDraftInput } from "../../../domain/entities/order-priced-draft.js";
import {
  type OrderRevisionToSave,
  type RevisableOrder,
  type RevisionActor,
  ensureNoShortfallDecision,
} from "../../domain/entities/order-revision.js";
import {
  settlementBy,
  type RecomposedRevision,
  type RevisionSettlement,
} from "../../domain/entities/revision-settlement.js";
import {
  OrderWithoutSalesTermsError,
  RevisionIntoClosedDayError,
  standingRevisionErrorOf,
} from "../../domain/errors/order-revision-errors.js";
import { ProductionPlanClosedError } from "../../../domain/errors/production-plan-closed.error.js";
import { windowRequesterOf } from "../../../domain/services/delivery-window.js";
import { BEFORE_INSCRIPTION } from "../../../cancellation/domain/services/cancellation-allowance.js";
import { cancellationOf } from "../../../cancellation/domain/services/order-cancellation.js";
import {
  quantitiesAfterArrestAllowed,
  type RevisionScope,
} from "../../domain/services/revision-after-arrest.js";
import {
  organizerBlockOf,
  revisabilityOf,
  standingBlockOf,
  type RevisionPurpose,
  type RevisionVerdict,
  type StandingRevisionBlock,
} from "../../domain/services/order-revisability.js";
import { audienceOfSalesTerms } from "../../../domain/services/sales-terms-of.js";
import { OrderLocale } from "../../../domain/value-objects/order-locale.js";
import { warnBeyondCap } from "../../../application/services/basket-promotions.service.js";
import { CancellationRule } from "../../../cancellation/application/services/cancellation-rule.js";
import { revisionPriceErrorOf } from "../../domain/errors/revision-price-errors.js";
import { replayableDiscountsOf } from "../../../domain/services/basket-discount-replay.js";
import {
  OrderComposition,
  type ComposedDraft,
  type RevisionPriceRefusal,
} from "../../../application/services/order-composition.service.js";
import {
  withoutWrittenGift,
  type OrderContent,
} from "../../../application/services/order-content.js";
import type { ExceededItemLimit } from "../../../../order-cutoffs/index.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { OrderIntake } from "../../../application/services/order-intake.service.js";
import type { OrderParties } from "../../../application/services/order-parties.js";
import { OrderPlanGate } from "../../../application/services/order-plan-gate.service.js";
import type { FrozenDeliveryFee } from "../../../application/services/pricing-context.service.js";
import {
  admitStaffItemLimits,
  NO_STAFF_ITEM_LIMITS,
  type StaffItemLimits,
} from "../../domain/services/revision-item-limits.js";
import { RevisionCutoffs } from "./revision-cutoffs.js";
import { ShelfRevising } from "./shelf-revising.service.js";
import { ensureShopTillStaysPickup } from "../../domain/services/shop-till-revision.js";
import { takenFromShelf } from "../../../domain/value-objects/order-supply.js";

/**
 * **Recomposer une commande passée** (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification ») — partagé par
 * la modification et par son devis, qui disent donc le même montant.
 *
 * Le calcul est celui de la passation ({@link OrderComposition}) ; ce service
 * n'ajoute que ce qui n'appartient qu'à la révision :
 *
 * - **R1** : la même frontière que l'annulation (`cancellationOf`) pour tous,
 *   et l'heure limite de l'ancienne ET de la nouvelle date pour le client ;
 *   pour l'équipe, la seule limite d'article des lignes ajoutées ou
 *   augmentées ({@link RevisionCutoffs}) ; aucune dérogation dépensée ;
 * - **R2** : payeur, société, principal, clientèle, CGV et langue relus sur la
 *   commande, jamais recalculés — la clientèle se lit sur les CGV figées
 *   (`salesTermsPro` ⇒ pro), et c'est elle qui ouvre ou ferme le point de
 *   retrait et la livraison (É13, Hugo, 2026-11-03), pas le statut de la
 *   société aujourd'hui. Le prix d'une ligne NOUVELLE, lui, se résout encore
 *   au statut d'aujourd'hui (la porte du prix) ;
 * - **R3** : les lignes déjà présentes à leur prix figé — et une quantité
 *   qui changerait ce prix est refusée, comme une remise de panier qui
 *   tomberait sous son seuil ; les remises sont REJOUÉES, jamais rejugées
 *   (`documentation/promotions/plan-remises-acquises.md`, § 10) ;
 * - **R4** : la surtaxe d'origine, recalculée sur son ajustement figé ; le bon
 *   déjà imputé, borné par l'agrégat ;
 * - **R5** : la nouvelle journée ouverte — et, pour le client, pas avant le
 *   premier jour commandable de sa clientèle (2026-10-28).
 */
@Injectable()
export class OrderRevising {
  private readonly logger = new Logger(OrderRevising.name);

  constructor(
    private readonly composition: OrderComposition,
    private readonly cutoffs: RevisionCutoffs,
    private readonly plans: OrderPlanGate,
    private readonly rule: CancellationRule,
    private readonly intake: OrderIntake,
    private readonly shelf: ShelfRevising,
    private readonly clock: Clock,
    // Facultatif pour les doubles des suites ; Nest l'injecte toujours.
    private readonly gifts: OrderGiftRevising = NO_ORDER_GIFTS,
  ) {}

  /**
   * R1 : la même frontière que l'annulation — annulée, prête, retirée,
   * engagée en comptabilité, remboursement en vol. Hors verrou pour refuser
   * tôt, sous verrou pour faire foi. « Inscrite » se tranche au guichet du
   * fournil, sous le verrou de la journée.
   *
   * Puis le régime (doc `modifier-une-commande.md`, §2.7.2) : sur le chemin
   * d'une modification (`revise`), une carte pas encore encaissée ; sur celui
   * d'une demande M4 (`request`), toute carte. Une carte encaissée passe :
   * l'agrégat trie son règlement après la composition (R2 bis). Puis les CGV
   * figées, sans lesquelles rien ne se recompose.
   *
   * Plan A2 (§ 7) : une commande que son statut dit déjà inscrite
   * (`confirmed`) n'est pas refusée pour l'équipe sur une commande au compte —
   * la portée devient `quantities`, que l'appelant fait respecter.
   *
   * @returns la portée : `full`, ou `quantities` si la commande est déjà inscrite.
   * @throws {OrderNotRevisableError} la commande ne se modifie plus.
   * @throws {CardOrderNotRevisableError} la commande se règle par carte (selon le chemin).
   * @throws {OrderWithoutSalesTermsError} une commande d'avant les CGV figées.
   * @throws {OrderBilledByOrganizerError} le client, sur une commande que l'organisateur facture.
   */
  async ensureRevisable(
    order: RevisableOrder,
    actorKind: RevisionActor["kind"],
    purpose: RevisionPurpose,
  ): Promise<RevisionScope> {
    // La règle est celle de l'agrégat ; rejouée ici sous le verrou de `orders`
    // que `OrderRevisionRepository.lock` vient de poser (E6b).
    ensureNoShortfallDecision(order);
    const standing = await this.standingOf(order, null, actorKind, purpose);
    if (standing.block !== null) {
      throw standingRevisionErrorOf(order.orderId, standing.block);
    }
    return standing.scope;
  }

  /**
   * **Ce que les vues disent de la modification** (§ 2.2) — la MÊME règle que le
   * geste, sans verrou : la frontière commune ({@link ensureRevisable}, avec
   * le jour d'inscription lu au fournil), puis pour le client l'arrêt du plan
   * et l'heure limite de la date actuelle, décidés comme {@link compose} les
   * oppose. Une indication : le `POST` relit tout.
   */
  async revisabilityOf(
    order: RevisableOrder,
    actorKind: RevisionActor["kind"],
    inscribedDay: string | null,
    purpose: RevisionPurpose,
  ): Promise<RevisionVerdict> {
    const { block: standing, scope } = await this.standingOf(
      order,
      inscribedDay,
      actorKind,
      purpose,
    );
    if (standing === null && scope === "quantities") {
      return { revisable: true, until: null, quantitiesOnly: true };
    }
    if (standing === null && takenFromShelf(order.supply)) {
      // Sur la vitrine, les gardes du circuit, pour l'équipe aussi (lot L5).
      return this.shelf.verdictOf(order, actorKind);
    }
    if (standing !== null || actorKind === "staff" || order.serviceDay === null) {
      return revisabilityOf({ standing, planClosedDay: null, cutoff: null });
    }
    const day = order.serviceDay;
    const [closed, cutoff] = await Promise.all([
      this.plans.isClosed(day),
      this.cutoffs.currentDay(order, day, this.clock.now()),
    ]);
    return revisabilityOf({
      standing,
      planClosedDay: closed ? day : null,
      cutoff,
    });
  }

  /**
   * La frontière commune, et la portée. « Inscrite » est le DERNIER refus que
   * la règle cherche (`cancellationOf`) : quand c'est lui, tout le reste est
   * passé, et l'équipe d'une commande au compte garde les quantités (plan A2,
   * § 7) — le guichet du fournil le tranche sous le verrou de la journée.
   */
  private async standingOf(
    order: RevisableOrder,
    inscribedDay: string | null,
    actorKind: RevisionActor["kind"],
    purpose: RevisionPurpose,
  ): Promise<{ readonly block: StandingRevisionBlock | null; readonly scope: RevisionScope }> {
    const decision = cancellationOf(
      await this.rule.stateOf(subjectOf(order), inscribedDay),
      // Une modification s'arrête à l'inscription, quel que soit le réglage
      // d'annulation du plan A1 : elle change ce qu'on fabrique. Au-delà, c'est
      // la portée `quantities` (plan A2), propre à la révision.
      BEFORE_INSCRIPTION,
    );
    const quantities =
      !decision.cancellable &&
      decision.block.kind === "inscribed" &&
      quantitiesAfterArrestAllowed(
        actorKind,
        order.paymentStatus,
        order.totalCents,
        order.settlementVenue,
        order.offer !== undefined,
        order.intendedSettlement,
      );
    const organizer = organizerBlockOf(decision, actorKind, order.settlementVenue);
    const standing = standingBlockOf(
      quantities ? { cancellable: true, regime: "account" } : decision,
      {
        paymentStatus: order.paymentStatus,
        totalCents: order.totalCents,
        hasSalesTerms: order.salesTerms !== null,
      },
      purpose,
    );
    return { block: organizer ?? standing, scope: quantities ? "quantities" : "full" };
  }

  /**
   * La commande telle qu'elle serait. `requireChange` : la modification exige
   * un changement (R6) ; le devis, non — il montre aussi le panier intact.
   *
   * `rulesOf` : les règles de qui s'appliquent, par défaut celles de l'auteur.
   * Le devis d'une DEMANDE (M4, décision de Hugo du 2026-10-23) chiffre la
   * commande voulue par le client avec les règles de l'équipe, parce que
   * c'est l'équipe qui l'appliquera (`ReviseOrderCommand` en son nom).
   */
  async compose(
    order: RevisableOrder,
    content: OrderContent,
    author: RevisionActor,
    options: RevisionOptions,
  ): Promise<ComposedRevision> {
    const { revision, settlement, refusals, itemLimits } = await this.quote(
      order,
      content,
      author,
      options,
    );
    const [first] = refusals;
    if (first !== undefined) {
      throw revisionPriceErrorOf(first);
    }
    // Sur les lignes chiffrées, pour nommer le produit d'un refus.
    const exceeded = admitStaffItemLimits(itemLimits, revision.state.lines);
    // Plan S1, R5 bis : le règlement de l'agrégat remonte — seule source du
    // montant que M1 rendra (`card_refund`).
    return { revision, settlement, exceeded };
  }

  /**
   * **Le devis** (plan des remises acquises, § 10.4) : la même recomposition,
   * mais un prix de ligne qui changerait ou une remise qui tomberait sous son
   * seuil n'y lève pas — il est rendu, par ligne et par remise, et la ligne
   * refusée est chiffrée à son prix figé. {@link compose} lève le premier.
   */
  async quote(
    placed: RevisableOrder,
    requested: OrderContent,
    author: RevisionActor,
    options: RevisionOptions,
  ): Promise<QuotedRevision> {
    const actor = options.rulesOf ?? author.kind;
    // La ligne offerte de côté (`plan-cadeaux-de-commande.md`, C8) : ni relue au
    // catalogue, ni retarifée, ni jugée par une garde.
    const gift = giftOf(placed);
    const order = { ...placed, lines: withoutGifts(placed.lines) };
    const content = withoutWrittenGift(requested, gift);
    // Avant toute composition : une livraison ferait chercher une zone et un
    // tarif pour une commande qui ne peut que se retirer. L'agrégat le
    // rejuge (`revisionOf`).
    ensureShopTillStaysPickup(order, content.fulfillmentMethod);
    // Une commande sur stock n'a ni plan ni heure limite : les gardes du
    // circuit les remplacent (plan du jour J, §13, lot L5).
    const fromShelf = takenFromShelf(order.supply);
    if (fromShelf) {
      await this.shelf.ensureOpen(order, actor);
    } else {
      await this.ensureDayOpen(order, content.requestedDeliveryDate, actor, options.decidedAt);
      await this.ensureFirstOrderableDay(
        order,
        content.requestedDeliveryDate,
        actor,
        options.decidedAt,
      );
    }
    await this.ensureAddedOnSale(order, content, author, options.decidedAt);
    // Une journée inchangée ne rejuge que les AJOUTS : un article sorti de la
    // sélection du jour même depuis la passation reste modifiable.
    await this.plans.ensureArticlesOpen(
      content.requestedDeliveryDate,
      sameDayDoorOf(order.companyId, actor === "staff"),
      options.decidedAt,
      content.requestedDeliveryDate === order.serviceDay
        ? addedSkus(order, content)
        : content.lines.map((line) => line.sku),
    );
    const parties: OrderParties = {
      companyId: order.companyId,
      placedByUserId: order.placedByUserId,
      placedByStaffId: order.placedByStaffId,
      buyerKind: order.buyerKind,
      // Le public figé à la saisie, jamais le réglage du jour (B1).
      promotionBuyerKind: promotionBuyerKindOf(order),
      // La composition d'une modification ne juge pas l'heure limite : ses
      // gardes de délai sont celles de ce service, qui ont leur propre asker.
      exceedItemLimits: false,
      // L'équipe qui modifie n'est pas tenue aux minimums d'achat.
      minimumsWaived: actor === "staff",
      // L'AUTEUR, pas `rulesOf` : une demande du client se chiffre aux règles
      // de l'équipe, et ne lui ouvre pas ses articles.
      staffEntry: author.kind === "staff",
    };
    const loaded = await this.composition.load({
      content,
      parties,
      revised: { lines: order.lines, discounts: replayableDiscountsOf(order) },
      // Sans effet en révision : ses lignes passent `priceRevisedLines`.
      caller: "checkout",
      // La méthode et le mode du port RELUS sur la commande (plan du centime,
      // § 5 ; V3, É9) : la composition chiffre dans l'unité de la commande,
      // avec le mode que l'agrégat appliquera.
      vatMethod: order.vatMethod,
      frozenDeliveryVatMode: order.deliveryVatMode,
      // R2 : la clientèle de la COMMANDE, lue sur ses CGV figées (É13, Hugo,
      // 2026-11-03) — jamais le statut de la société aujourd'hui.
      frozenAudience: frozenAudienceOf(order),
      // Le tarif de livraison du jour de la passation (1a, Hugo, 2026-11-05) :
      // un frais relevé depuis ne renchérit pas la commande.
      frozenDeliveryFee: frozenDeliveryFeeOf(order),
      // Le port offert d'une commande issue d'un reliquat (décision 14) : le
      // seuil du franco vaut 0 dans toute zone, même celle d'une autre adresse.
      offeredDelivery: order.deliveryOffered || offersDelivery(options, content),
      deliveryRequester: deliveryRequesterOf(order, content, author),
      // Le payeur de la commande et le jour révisé : les lignes nouvelles sont
      // tenues au tarif convenu (QD8).
      negotiated: { payerCompanyId: order.billedCompanyId, day: content.requestedDeliveryDate },
    });
    if (!fromShelf && actor === "customer") {
      await this.cutoffs.ensureCustomerBefore(order, content, options.decidedAt);
    }
    const arranged = await this.composition.arrange(
      content,
      parties,
      loaded.context,
      // É12 (Hugo, 2026-11-03) : la règle de la passation, E1 comprise.
      windowRequesterOf(order.companyId, choosesTimeAsStaff(order, content, author)),
      options.decidedAt,
    );
    const input = revisedInputOf(
      order,
      // R4 : la surtaxe de la passation, ni créée ni retirée — son ajustement
      // figé, que `priceBasket` applique au nouveau sous-total.
      OrderComposition.draftOf(content, loaded.context, arranged, {
        lateFee: order.lateFeeAdjustment,
      }),
    );
    // Contre la commande ENTIÈRE : son cadeau d'avant se compare à celui d'après.
    const { revision, settlement } = recomposedOf(
      placed,
      { ...input, gift: await this.revisedGift(gift, order, content) },
      author,
      options,
      offersDelivery(options, content),
    );
    const itemLimits =
      fromShelf || actor === "customer"
        ? NO_STAFF_ITEM_LIMITS
        : await this.cutoffs.staffItemLimits(order, content, {
            decidedAt: options.decidedAt,
            exceedItemLimits: options.exceedItemLimits ?? false,
          });
    // Les remises rejouées que la révision ferait perdre, lues sur LE calcul
    // de l'agrégat — il n'est plus refait ici (L7, 2026-11-04).
    const notes = revision.pricingNotes;
    warnBeyondCap(this.logger, notes);
    return {
      revision,
      settlement,
      refusals: [...loaded.keptRefusals, ...notes.refusals],
      itemLimits,
    };
  }

  /**
   * Les articles qu'un particulier AJOUTE sont de l'opération choisie pour eux,
   * s'il y en a une. Ceux que la commande porte déjà ne se rejugent pas.
   *
   * L'AUTEUR, pas `rulesOf` : une demande du client se chiffre aux règles de
   * l'équipe, qui, elle, n'est jamais retenue.
   *
   * @throws {OutsidePublicOperationError}
   */
  private async ensureAddedOnSale(
    order: Pick<RevisableOrder, "companyId" | "lines">,
    content: OrderContent,
    author: RevisionActor,
    decidedAt: Instant,
  ): Promise<void> {
    if (author.kind === "staff") {
      return;
    }
    await this.intake.ensureWithinPublicOperation(
      order.companyId,
      addedSkus(order, content),
      decidedAt,
    );
  }

  /** La ligne offerte suit les articles qui y donnent droit ; sans elle, rien ne s'ajoute. */
  private revisedGift(
    current: OrderGiftLine | null,
    order: Pick<RevisableOrder, "lines">,
    content: OrderContent,
  ): Promise<OrderGiftLine | null> {
    return current === null
      ? Promise.resolve(null)
      : this.gifts.revised({ current, before: order.lines, after: content.lines });
  }

  /**
   * **Sous le verrou de la ligne `orders`** : la vitrine OU la journée,
   * jamais les deux (plan du jour J, §11.2, §13). Une commande sur stock
   * prend le verrou du stock et rejuge le reste ; une commande fabriquée
   * tient sa journée, après le guichet du fournil.
   *
   * @throws {ShelfStockShortError} sur stock : une hausse dépasse le reste.
   * @throws {RevisionIntoClosedDayError} la commande changerait pour une journée arrêtée.
   * @throws {ProductionPlanClosedError} le client modifie une commande d'une journée arrêtée.
   */
  async holdSupply(
    order: RevisableOrder,
    revision: OrderRevisionToSave,
    actor: RevisionActor,
  ): Promise<void> {
    if (takenFromShelf(order.supply)) {
      await this.shelf.hold(order, revision);
      return;
    }
    await this.holdDay(revision, actor);
  }

  /** La nouvelle journée n'a pas été arrêtée depuis la composition. */
  private async holdDay(revision: OrderRevisionToSave, actor: RevisionActor): Promise<void> {
    if (revision.serviceDay === null || !(await this.plans.hold(revision.serviceDay))) {
      return;
    }
    if (revision.serviceDay !== revision.previousServiceDay) {
      throw new RevisionIntoClosedDayError(revision.serviceDay);
    }
    if (actor.kind === "customer") {
      throw new ProductionPlanClosedError(revision.serviceDay);
    }
  }

  /**
   * R5, hors verrou. Une date qui CHANGE vise une journée ouverte et pas trop
   * proche ; une date inchangée sur une journée arrêtée reste à l'équipe — c'est
   * une commande reçue « hors plan », que le retirage reprendra.
   */
  private async ensureDayOpen(
    order: RevisableOrder,
    day: string | null,
    actor: RevisionActor["kind"],
    decidedAt: Instant,
  ): Promise<void> {
    // L'arrêt se juge maintenant ; le « jour même », au geste (R6).
    const closed = await this.plans.isClosed(day);
    if (day !== order.serviceDay) {
      if (closed && day !== null) {
        throw new RevisionIntoClosedDayError(day);
      }
      // La porte de la révision : celle de qui modifie (lot L4 du jour J).
      await this.plans.ensureNotTooSoon(
        day,
        sameDayDoorOf(order.companyId, actor === "staff"),
        decidedAt,
      );
      return;
    }
    if (closed && actor === "customer") {
      throw new ProductionPlanClosedError(day ?? "");
    }
  }

  /**
   * Le premier jour commandable (`commandes/passation/ouverture-de-la-boutique.md`),
   * pour le client et quand la date CHANGE seulement : une commande déjà
   * passée pour une journée plus tôt n'est pas touchée, et l'équipe n'y est
   * pas soumise. La porte est celle de la passation, exemptions comprises ;
   * la clientèle est relue au statut de la société aujourd'hui.
   *
   * @throws {ServiceDayBeforeFirstOrderableDayError} la nouvelle journée précède le premier jour.
   */
  private async ensureFirstOrderableDay(
    order: RevisableOrder,
    day: string | null,
    actor: RevisionActor["kind"],
    decidedAt: Instant,
  ): Promise<void> {
    if (actor === "staff" || day === order.serviceDay) {
      return;
    }
    await this.intake.ensureServiceDayFor(
      order.companyId,
      { userId: order.placedByUserId },
      day,
      decidedAt,
    );
  }
}

/**
 * `requireChange` : R6 ; `rulesOf` : les règles de qui s'appliquent (cf.
 * {@link OrderRevising.compose}).
 *
 * `decidedAt` (plan S2, R6) : l'instant où le geste a été décidé — l'heure
 * limite, le « jour même », le premier jour commandable et les opérations
 * datées s'y jugent. M1 et son devis passent l'horloge ; une hausse appliquée
 * après paiement passera la création de son projet. Restent jugés
 * MAINTENANT : le chiffrage, l'arrêt du plan et le guichet du fournil.
 */
export interface RevisionOptions {
  readonly requireChange: boolean;
  readonly rulesOf?: RevisionActor["kind"];
  readonly decidedAt: Instant;
  /**
   * Plan S2 (R2 bis, §2.4) : le geste, quand il exige un changement — M1
   * (par défaut : comme la commande, ou la baisse carte rendue, plan S1) ou
   * `card_complement` (la hausse payée par un complément). Tout autre
   * règlement est refusé, nommé, par l'agrégat.
   */
  readonly expected?: "card_complement";
  /**
   * L'équipe a le droit `lfc_product_limit_override` (lu au contrôleur) :
   * une ligne ajoutée dont le produit le permet dépasse sa limite. Absent :
   * faux — le client, la hausse, une demande appliquée.
   */
  readonly exceedItemLimits?: boolean;
  /**
   * L'équipe offre la livraison sur cette commande (Hugo, 2026-12-29). Sans
   * effet sur un retrait. Absent : le client, la hausse, une demande appliquée.
   */
  readonly offerDelivery?: boolean;
}

/** L'offre ne vaut que pour une livraison : posée sur un retrait, elle y resterait. */
function offersDelivery(
  options: RevisionOptions,
  content: Pick<OrderContent, "fulfillmentMethod">,
): boolean {
  return options.offerDelivery === true && content.fulfillmentMethod === "delivery";
}

/**
 * **Qui choisit l'heure** en révisant : l'AUTEUR, comme pour la livraison — une
 * demande du client ne prend pas la liberté de l'équipe. Une heure **déjà
 * convenue** n'est plus une demande : le client qui corrige sa note la garde.
 */
function choosesTimeAsStaff(
  order: Pick<RevisableOrder, "agreed" | "fulfillment">,
  content: Pick<OrderContent, "requestedWindow">,
  author: RevisionActor,
): boolean {
  const agreed = order.agreed.window.value;
  const wanted = content.requestedWindow ?? null;
  return (
    author.kind === "staff" ||
    (order.fulfillment.method === "delivery" &&
      agreed !== null &&
      wanted !== null &&
      agreed.start === wanted.start &&
      agreed.end === wanted.end)
  );
}

/**
 * **Qui demande la livraison** en révisant : l'AUTEUR, jamais `rulesOf` — le
 * devis d'une demande du client suit les règles de l'équipe, et lui ouvrirait
 * une livraison fermée pour lui. Une livraison déjà convenue à la même adresse
 * n'est plus une demande : le client qui corrige sa note la garde.
 */
function deliveryRequesterOf(
  order: Pick<RevisableOrder, "fulfillment">,
  content: Pick<OrderContent, "fulfillmentMethod" | "deliveryAddress">,
  author: RevisionActor,
): DeliveryRequester {
  const agreed = order.fulfillment.deliveryAddress ?? null;
  const wanted = content.deliveryAddress;
  const kept =
    order.fulfillment.method === "delivery" &&
    agreed !== null &&
    wanted !== null &&
    agreed.ligne1 === wanted.ligne1 &&
    agreed.codePostal === wanted.codePostal &&
    agreed.ville === wanted.ville;
  return author.kind === "staff" || kept ? "staff" : "customer";
}

/**
 * Une révision chiffrée, son règlement vu par son auteur (plan S2, R3 — le
 * devis l'annonce), et les refus de prix que le devis montre (§ 10.4).
 */
export interface QuotedRevision {
  readonly revision: OrderRevisionToSave;
  readonly settlement: RevisionSettlement;
  readonly refusals: readonly RevisionPriceRefusal[];
  /**
   * La limite d'article des lignes que l'équipe soumet : celles qu'elle
   * ferme et celles qu'elle dépasse. Le devis les annonce sans refuser ;
   * {@link OrderRevising.compose} refuse. Vide pour le client.
   */
  readonly itemLimits: StaffItemLimits;
}

/** Une révision recomposée, et les limites d'article qu'elle dépasse. */
export interface ComposedRevision extends RecomposedRevision {
  readonly exceeded: readonly ExceededItemLimit[];
}

/**
 * L'entrée de l'agrégat : la composition du jour, et tout ce que la révision
 * relit sur la commande sans le recalculer (R2, R4).
 *
 * @throws {OrderWithoutSalesTermsError} une commande d'avant les CGV figées.
 */
function revisedInputOf(order: RevisableOrder, composed: ComposedDraft): PricedDraftInput {
  const salesTerms = order.salesTerms;
  if (salesTerms === null) {
    throw new OrderWithoutSalesTermsError(order.orderId);
  }
  return {
    ...composed,
    companyId: order.companyId,
    billedCompanyId: order.billedCompanyId,
    principal: order.principal,
    placedByUserId: order.placedByUserId,
    placedByStaffId: order.placedByStaffId,
    buyerKind: order.buyerKind,
    ...(order.promotionBuyerKind === null ? {} : { promotionBuyerKind: order.promotionBuyerKind }),
    catalogVersionId: order.catalogVersionId,
    // Le bon garde la part déjà déduite : l'agrégat la borne au nouveau total,
    // et la révision refuse qu'elle baisse (§ 2.3, R4). Dans l'unité de la méthode :
    // la valeur faciale TTC pour `exact_ht` (relue par `toRevisableOrder`).
    voucher:
      order.voucher === null
        ? null
        : { id: order.voucher.id, valueCents: order.voucher.appliedCents },
    salesTerms,
    locale: order.locale === null ? null : OrderLocale.of(order.locale),
  };
}

/**
 * La clientèle figée de la commande, tirée de ses CGV (`salesTermsOf` à
 * rebours) ; `null` sans CGV figées — la révision les refuse plus loin
 * ({@link revisedInputOf}), et le chargement retombe alors sur aujourd'hui.
 */
function frozenAudienceOf(order: RevisableOrder): CustomerAudience | null {
  return order.salesTerms === null ? null : audienceOfSalesTerms(order.salesTerms.document);
}

/**
 * Le tarif de livraison figé à la passation, et sa zone (plan
 * `frais-et-livraison-offerte.md`, Hugo, 2026-11-05) ; `null` en retrait ou
 * sur une commande d'avant le barème figé. Le seuil du franco figé l'accompagne
 * (1b) : la révision rejuge le franco contre lui.
 */
function frozenDeliveryFeeOf(order: RevisableOrder): FrozenDeliveryFee | null {
  const zoneId = order.fulfillment.deliveryZoneId;
  const fee = order.deliveryFeeAdjustment;
  return zoneId === null || fee === null
    ? null
    : { zoneId, fee, freeDeliveryThresholdCents: order.freeDeliveryThresholdCents };
}

/** L'état que la règle de l'annulation lit, tiré de la commande. */
function subjectOf(order: RevisableOrder) {
  return {
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    placedByUserId: order.placedByUserId,
    companyId: order.companyId,
    fulfillmentMethod: order.fulfillment.method,
    supply: order.supply,
    status: order.status,
    paymentStatus: order.paymentStatus,
    totalCents: order.totalCents,
    settlementVenue: order.settlementVenue,
    intendedSettlement: order.intendedSettlement,
    offered: order.offer !== undefined,
    serviceDay: order.serviceDay,
    cancelledAt: order.cancelledAt,
    stripePaymentIntentId: order.stripePaymentIntentId,
    loyaltyVoucherId: order.voucher?.id ?? null,
    refunds: order.refunds,
  };
}

/**
 * La recomposition selon le geste (plan S2, R2 bis, R15) : la modification
 * exige son règlement et un changement — l'agrégat refuse ; le devis ne lève
 * pas sur le règlement, il l'annonce (R3), vu par l'auteur.
 *
 * @throws {CardOrderNotRevisableError} la modification, sur un règlement qui n'est pas le sien.
 * @throws {CardIncreaseNotApplicableError} une hausse par carte sur une commande qui ne l'est pas.
 */
function recomposedOf(
  order: RevisableOrder,
  input: PricedDraftInput,
  author: RevisionActor,
  options: RevisionOptions,
  offered: boolean,
): RecomposedRevision {
  if (!options.requireChange) {
    const { revision, settlement } = Order.recompose(order, input, offered);
    return { revision, settlement: settlementBy(settlement, author.kind) };
  }
  if (options.expected === "card_complement") {
    return Order.reviseWithComplement(order, input, author.kind);
  }
  return Order.revise(order, input, author.kind, offered);
}

/** Les articles que la révision ajoute, absents de la commande telle que passée. */
function addedSkus(order: Pick<RevisableOrder, "lines">, content: OrderContent): readonly string[] {
  const placed = new Set(order.lines.map((line) => line.sku));
  return content.lines.map((line) => line.sku).filter((sku) => !placed.has(sku));
}
