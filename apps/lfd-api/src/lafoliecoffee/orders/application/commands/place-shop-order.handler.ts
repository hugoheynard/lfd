import { orderPretaxCents } from "@lfd/money";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { CommerceOrderPlacedFact } from "../../../../delivery/channels/commerce/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  type CardPaymentPayer,
  CardPayments,
  type CardPaymentPreparation,
} from "../../../../payment/channels/requests/index.js";
import type { Order } from "../../domain/entities/order.js";
import {
  IdempotencyKeyReusedError,
  OrderAlreadyInFlightError,
} from "../../domain/errors/order-errors.js";
import { OrderPlacedEvent } from "../../domain/events/order-placed.event.js";
import { LoyaltyEarningPreview } from "../../domain/ports/loyalty-earning-preview.js";
import { WelcomeBonusPreview } from "../../domain/ports/welcome-bonus-preview.js";
import { GuestBuyerRegistrar } from "../../domain/ports/guest-buyer.registrar.js";
import { OrderRepository, type PlacedOrder } from "../../domain/ports/order.repository.js";
import { NO_ORDER_GIFTS, OrderGifts } from "../../domain/ports/order-gifts.js";
import { OrderReader } from "../../domain/ports/order.reader.js";
import { ShopOrderIdempotencyStore } from "../../domain/ports/shop-order-idempotency.store.js";
import { orderFingerprint } from "../../domain/services/order-fingerprint.js";
import { ensureTotalSeen } from "../../domain/services/seen-total.js";
import { GuestIdentity } from "../../domain/value-objects/guest-identity.js";
import { OrderLocale } from "../../domain/value-objects/order-locale.js";
import { OrderDrafting } from "../services/order-drafting.service.js";
import { OrderMarketingConsent } from "../services/order-marketing-consent.js";
import { CustomerCancellationDeadline } from "../../cancellation/application/services/customer-cancellation-deadline.js";
import { addProposedGift } from "../services/order-gift-composing.js";
import { OrderIntake } from "../services/order-intake.service.js";
import { PlaceShopOrderCommand, type PlaceShopOrderResult } from "./place-shop-order.command.js";
import { GUEST_BUYER } from "../../domain/value-objects/order-buyer-kind.js";

import {
  ORDER_CARD_SUBJECT_TYPE,
  PERSONAL_CARD_TAG,
  orderCardSubject,
} from "../services/order-card-subject.js";
import { orderCardLabel } from "../services/order-card-label.js";

/**
 * **Commander sans compte** — plan
 * `documentation/commandes/passation/architecture-commande-sans-compte.md`, §5 et lot C.
 *
 * ## Ce qu'il partage avec la passation connectée, et ce qu'il ne partage pas
 *
 * La composition du panier est **la même** : {@link OrderDrafting} ré-résout les
 * prix au catalogue, déduit la zone du code postal, applique la remise du point
 * de retrait, et l'agrégat calcule ses montants. Un second chemin de composition
 * aurait fini par appliquer une autre remise — sur celui des deux qu'on teste le
 * moins.
 *
 * Trois choses diffèrent, et ce sont exactement les trois que le plan nomme :
 *
 * 1. **le porteur n'existe pas encore.** On l'inscrit : un `User` sans identité
 *    de connexion, ce qui fait marcher sans une ligne de changement le courriel
 *    de confirmation, le QR de retrait et la fiche de commande (lot D) ;
 * 2. **le règlement n'est pas une question.** C'est la carte, toujours : le
 *    crédit se négocie avec une société cliente, et il n'y en a pas ;
 * 3. **le rejeu ne rend aucun secret de paiement.** Cf. {@link replay}.
 *
 * ## Ce qu'il ne fait pas, structurellement
 *
 * Ni mur de membre, ni dérogation d'heure limite : les deux supposent une
 * société, et il n'y en a pas. Ce n'est pas un contrôle omis — c'est un contrôle
 * qui n'a rien à mordre, et `OrderDrafting` le sait déjà (il ne consulte le
 * registre des dérogations que si `companyId` n'est pas nul, vérifié le
 * 2026-09-17).
 */
@CommandHandler(PlaceShopOrderCommand)
export class PlaceShopOrderHandler implements ICommandHandler<
  PlaceShopOrderCommand,
  PlaceShopOrderResult
> {
  constructor(
    private readonly buyers: GuestBuyerRegistrar,
    private readonly drafting: OrderDrafting,
    private readonly orders: OrderRepository,
    private readonly payments: CardPayments,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
    private readonly keys: ShopOrderIdempotencyStore,
    private readonly reader: OrderReader,
    private readonly unitOfWork: UnitOfWork,
    private readonly durable: DurablePublisher,
    private readonly intake: OrderIntake,
    private readonly earning: LoyaltyEarningPreview,
    private readonly welcome: WelcomeBonusPreview,
    private readonly cancellationDeadline: CustomerCancellationDeadline,
    private readonly consent: OrderMarketingConsent,
    // Facultatif pour les doubles des suites ; Nest l'injecte toujours.
    private readonly gifts: OrderGifts = NO_ORDER_GIFTS,
  ) {}

  /**
   * **La clé d'abord, tout le reste ensuite** — comme sur le chemin connecté, et
   * l'ordre n'est pas négociable : l'intention Stripe est créée AVANT que la
   * commande soit persistée, donc un garde posé plus bas laisserait déjà passer
   * une seconde intention pour un double clic.
   *
   * Ce qui suit la réclamation est enveloppé : tout échec levé **avant**
   * l'écriture rend la clé, parce que le client doit pouvoir corriger et
   * renvoyer. Le critère est la POSITION, jamais la nature de l'erreur.
   */
  async execute(command: PlaceShopOrderCommand): Promise<PlaceShopOrderResult> {
    const { payload } = command;
    // La livraison sans compte ne se juge plus ici : la clé `publicDelivery` a
    // été retirée le 2026-10-09, et c'est le réglage « Livraison » (`openToB2c`)
    // que `CartAdjustments.forDelivery` oppose pendant la composition, comme au
    // devis. Le refus vient donc après la réclamation de la clé, qui est rendue.
    const key = payload.idempotencyKey;
    // `null` de société : une commande publique n'en a pas, et l'empreinte doit
    // le dire comme l'autre surface le dit — deux paniers identiques passés pour
    // deux maisons différentes sont deux commandes.
    const claim = await this.keys.claim(key, orderFingerprint(payload, null), this.clock.now());
    if (claim.kind === "mismatch") {
      throw new IdempotencyKeyReusedError();
    }
    if (claim.kind === "in_flight") {
      throw new OrderAlreadyInFlightError();
    }
    if (claim.kind === "replayed") {
      return this.replay(claim.orderId);
    }
    try {
      return await this.placeOnce(payload);
    } catch (error) {
      await this.keys.release(key);
      throw error;
    }
  }

  /** La passation elle-même. Tout ce qui échoue ici l'a fait AVANT l'écriture. */
  private async placeOnce(
    payload: PlaceShopOrderCommand["payload"],
  ): Promise<PlaceShopOrderResult> {
    // L'identité passe par le DOMAINE avant d'atteindre la base : le contrôleur
    // n'a validé qu'une forme, et c'est le value object qui refuse une adresse
    // qui n'en est pas une. Même goulot que l'ouverture d'accès du commercial.
    const buyer = GuestIdentity.declare(payload.buyer);
    // Sans compte = particulier. Refusé AVANT d'inscrire le porteur : une
    // boutique fermée, ou des CGV cochées périmées, ne laissent pas de
    // personne sans commande derrière elles — ni une journée d'avant le
    // premier jour commandable des particuliers (2026-10-28).
    await this.intake.admit(
      null,
      { email: buyer.forRegistration().email },
      payload.salesTerms,
      payload.requestedDeliveryDate,
      payload.lines.map((line) => line.sku),
    );
    // 🔴 **Inscrit AVANT la composition**, et ce n'est pas gratuit : un refus
    // levé plus bas — SKU inconnu, secteur non desservi, heure limite dépassée —
    // laisse derrière lui une personne sans commande.
    //
    // Assumé, faute de mieux : l'agrégat porte son `placedByUserId` dès sa
    // construction, donc l'inscrire plus tard demanderait de composer la
    // commande autour d'un porteur qui n'existe pas. Et une ligne orpheline ne
    // coûte rien ici — elle n'ouvre aucun accès (aucune identité de connexion),
    // elle ne reçoit aucun courriel (rien n'est publié), et D2 assume déjà que
    // deux visiteurs d'une même adresse font deux lignes.
    const buyerUserId = await this.buyers.register(buyer.forRegistration());
    // `waiverUsed` n'est pas lu : sans société, `OrderDrafting` ne consulte
    // jamais le registre des dérogations et rend donc toujours `null` (vérifié
    // le 2026-09-17). Le nommer pour l'ignorer laisserait croire qu'on a choisi
    // de ne pas le consommer.
    const { order } = await this.drafting.draft(
      // La boutique publique, `@Public()` : un invité, en dur (§ 13.7).
      {
        companyId: null,
        placedByUserId: buyerUserId,
        placedByStaffId: null,
        buyerKind: GUEST_BUYER,
        // La boutique ne passe jamais outre la limite d'un produit.
        exceedItemLimits: false,
      },
      payload,
      // Un invité n'a pas de bons : son contrat n'en nomme aucun (plan des points, C3).
      null,
      OrderLocale.ofOptional(payload.locale),
      "checkout",
    );
    // Le délai d'annulation du réglage d'AUJOURD'HUI, figé (Hugo, 2026-10-26).
    await this.cancellationDeadline.fixOn(order);
    // Après toutes les gardes : elles ont jugé ce que le client a demandé (C5).
    await addProposedGift(this.gifts, order, payload, { companyId: null, at: this.clock.now() });
    // Le total vu, avant le règlement : aucune intention sans commande (T2).
    ensureTotalSeen(order.totalCents, payload.expectedTotalCents);

    const declared = buyer.forRegistration();
    const intent = await this.settle(order, {
      userId: buyerUserId,
      name: declared.firstName,
      email: declared.email,
    });
    const placed = await this.persist(order, payload, intent);

    // Fait de domaine, publié APRÈS persistance. C'est lui qui déclenche le
    // courriel de confirmation et son QR — le porteur inscrit plus haut a une
    // adresse, donc l'envoi part vraiment (plan §5).
    this.events.publish(
      new OrderPlacedEvent(
        placed.id,
        placed.orderNumber,
        buyerUserId,
        null,
        order.totalCents,
        orderPretaxCents(order.amounts()),
        order.clientele,
      ),
    );

    // « Créez votre compte : N points offerts, et cette commande vous
    // rapportera M points » : la fonction même du crédit, sur l'assiette que la
    // commande a écrite, et la règle même du bonus. Le porteur inscrit n'en
    // gagne aucun tant qu'il n'est pas un compte — `earningFor` l'exige.
    const loyaltyPointsWithAccount = await this.earning.pointsToEarn({
      buyerUserId,
      ...order.earningAmounts,
    });
    const welcomeBonusPoints = await this.welcome.pointsOnJoining();
    const base = {
      id: placed.id,
      orderNumber: placed.orderNumber,
      loyaltyPointsWithAccount,
      welcomeBonusPoints,
    };
    if (intent === null) {
      return base;
    }
    return {
      ...base,
      payment: {
        collection: intent.collection,
        amountCents: order.totalCents,
      },
    };
  }

  /**
   * LA COMMANDE ET SA CLÉ, ENSEMBLE. Il n'existe aucun instant où la commande
   * est écrite et la clé ne l'est pas — le seul état que ce dispositif ne
   * survivrait pas : ni rendable (la commande existe), ni reprenable (on en
   * passerait une seconde).
   *
   * 🔴 Si la transaction échoue — le reste de la vitrine pris entre-temps par
   * une autre passation (plan du jour J, §12, lot L4), l'arrêt du plan, le
   * cadeau épuisé —,
   * l'intention déjà créée est rendue (`release`), comme sur le chemin
   * connecté : jamais confirmée, elle ne serait jamais débitée, mais elle
   * resterait orpheline. `release` ne lève jamais.
   */
  private async persist(
    order: Order,
    payload: PlaceShopOrderCommand["payload"],
    intent: CardPaymentPreparation | null,
  ): Promise<PlacedOrder> {
    try {
      return await this.unitOfWork.run(async () => {
        // La journée — ou, sur stock, la vitrine — d'abord, sous son verrou :
        // l'arrêt du plan ou la passation concurrente ne passent plus entre
        // la composition et l'écriture (lot O3, S5 ; plan du jour J, §12).
        await this.drafting.holdSupply(order, payload.requestedDeliveryDate);
        // L'offre cadeau, sous son verrou, avant toute autre ligne : elle refuse
        // (409) si la place ou la quantité composée ne tient plus (C6).
        if (order.gift !== null) {
          await this.gifts.hold(order.gift, this.clock.now());
        }
        const written = await this.orders.place(order);
        if (intent !== null) {
          await this.payments.attach(orderCardSubject(written.id), intent.prepared, "first");
        }
        await this.keys.resolve(payload.idempotencyKey, written.id);
        // La case des offres, pour après la validation (C2, règles 17 et 21) :
        // une adresse d'invité n'est jamais prouvée — double confirmation.
        this.consent.collect(
          written.id,
          { address: payload.buyer.email, addressProven: false },
          payload.marketingConsent,
        );
        // La livraison situe l'adresse : un fait durable, écrit avec la commande (CA0).
        await this.durable.publish(new CommerceOrderPlacedFact(written.id).durableFact());
        return written;
      });
    } catch (error) {
      if (intent !== null) {
        await this.payments.release(intent.prepared);
      }
      throw error;
    }
  }

  /**
   * **Le rejeu : la même commande, et RIEN de plus.**
   *
   * 🔴 Aucune intention n'est redemandée au prestataire, là où
   * `PlaceOrderHandler.replay()` en redemande une. La différence est le cœur du
   * dispositif public : `retrieveIntent` rend un `clientSecret` **vivant**, et
   * cette surface-ci n'a pas de jeton pour décider qui a le droit de l'obtenir.
   * Détenir une clé — que le client choisit, donc qu'on peut tenter — rendrait
   * sinon une commande ET de quoi payer dessus (plan §5, objection B4).
   *
   * Conséquence assumée, et c'est D4 : un règlement interrompu perd le
   * **paiement**, pas la **commande**. Elle existe, elle se règle au comptoir ou
   * sur relance.
   */
  private async replay(orderId: string): Promise<PlaceShopOrderResult> {
    const found = await this.reader.findById(orderId);
    if (found === null) {
      // Une clé résolue vers une commande introuvable est une incohérence de
      // base, pas un cas métier : mieux vaut le silence d'un rejeu sans
      // règlement qu'une réponse inventée.
      throw new OrderAlreadyInFlightError();
    }
    return {
      id: found.view.id,
      orderNumber: found.view.orderNumber,
      loyaltyPointsWithAccount: null,
      welcomeBonusPoints: null,
    };
  }

  /**
   * **La carte, toujours** — dès qu'il y a quelque chose à encaisser.
   *
   * Pas de `settlement` à lire : le contrat public n'en porte pas. Le compte se
   * négocie avec une société cliente, et un panier n'en est pas une ; le lui
   * offrir depuis une surface anonyme reviendrait à accorder un crédit à
   * quiconque tape une adresse.
   *
   * Un total nul ne crée aucune intention : Stripe refuserait un montant de
   * zéro, et il n'y a rien à encaisser.
   */
  private async settle(
    order: Order,
    payer: CardPaymentPayer,
  ): Promise<CardPaymentPreparation | null> {
    if (order.totalCents <= 0) {
      order.deferPayment();
      return null;
    }
    const preparation = await this.payments.prepare(
      ORDER_CARD_SUBJECT_TYPE,
      order.totalCents,
      PERSONAL_CARD_TAG,
      // L'acheteur qui vient de se déclarer paie (le-pointage-stripe.md, § 7).
      orderCardLabel({ channel: "shop", kind: "first", orderId: null, orderNumber: null, payer }),
    );
    order.payByCard(preparation.prepared.providerRef);
    return preparation;
  }
}
