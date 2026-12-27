import { orderPretaxCents } from "@lfd/money";
import { Clock } from "../../../../platform/time/clock.js";
import { OrderCutoffWaiverGate } from "../../domain/ports/order-cutoff-waiver.gate.js";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { CommerceOrderPlacedFact } from "../../../../delivery/channels/commerce/index.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import {
  CardPayments,
  type CardPaymentPreparation,
} from "../../../../payment/channels/requests/index.js";
import type { Order } from "../../domain/entities/order.js";

import {
  IdempotencyKeyReusedError,
  OrderAlreadyInFlightError,
} from "../../domain/errors/order-errors.js";
import { OrderPlacedEvent } from "../../domain/events/order-placed.event.js";
import { OrderGuardReader } from "../../domain/ports/order-guard.reader.js";
import { OrderIdempotencyStore } from "../../domain/ports/order-idempotency.store.js";
import { LoyaltyVoucherQuoteReader } from "../../domain/ports/loyalty-voucher-quote.reader.js";
import { LoyaltyVoucherRedemption } from "../../domain/ports/loyalty-voucher-redemption.js";
import { NO_ORDER_GIFTS, OrderGifts } from "../../domain/ports/order-gifts.js";
import { OrderReader } from "../../domain/ports/order.reader.js";
import { OrderRepository, type PlacedOrder } from "../../domain/ports/order.repository.js";
import { ensureOrderMember } from "../../domain/services/order-access.js";
import { orderFingerprint } from "../../domain/services/order-fingerprint.js";
import { ensureTotalSeen } from "../../domain/services/seen-total.js";
import { OrderLocale } from "../../domain/value-objects/order-locale.js";
import { OrderMarketingConsent } from "../services/order-marketing-consent.js";
import { CustomerCancellationDeadline } from "../../cancellation/application/services/customer-cancellation-deadline.js";
import { OrderDrafting } from "../services/order-drafting.service.js";
import { commitOrderBudget } from "../services/order-budget-commitment.js";
import { PayerCommitmentRequirements } from "../../domain/ports/payer-commitment-requirements.js";
import {
  ExternalOrderNumberPolicy,
  NO_EXTERNAL_ORDER_NUMBER,
} from "../../domain/ports/external-order-number-policy.js";
import { takeExternalOrderNumber } from "../services/order-external-order-number.js";
import {
  NO_SEPARATE_INVOICE_CHOICE,
  SeparateInvoiceChoicePolicy,
} from "../../domain/ports/separate-invoice-choice-policy.js";
import { takeSeparateInvoiceChoice } from "../services/separate-invoice-choice.js";
import { addProposedGift } from "../services/order-gift-composing.js";
import { OrderIntake } from "../services/order-intake.service.js";
import { OrderCardRetrieval } from "../../domain/ports/order-card-payments.js";
import { orderCardSubject } from "../services/order-card-subject.js";
import { settleOrder } from "../services/order-settlement.js";
import {
  orderCardChannelOf,
  orderCardLabel,
  orderCardPayer,
} from "../services/order-card-label.js";
import { OrderRecipientReader } from "../../domain/ports/order-recipient.reader.js";
import { PlaceOrderCommand, type PlaceOrderResult } from "./place-order.command.js";
import { REGISTERED_BUYER } from "../../domain/value-objects/order-buyer-kind.js";

/**
 * Passe une commande — **zéro friction**, le client pour lui-même.
 *
 * Le handler **orchestre** ; la composition du panier vit dans {@link OrderDrafting}
 * (prix ré-résolus, acheminement, ajustements) et le **calcul monétaire** dans
 * l'agrégat `Order`. Ne restent ici que les deux décisions propres à ce chemin :
 * - le mur **membre**, SEULEMENT si une entreprise est visée (sinon personnelle) ;
 * - le règlement : `payByCard` si une carte est requise et le total > 0, sinon
 *   `deferPayment`.
 *
 * Pour une carte, l'intention est préparée AVANT la persistance (par le bloc
 * `card-payment`), dimensionnée sur `order.totalCents`, et rattachée DANS sa
 * transaction : une commande `pending` porte toujours son intention, et sa
 * ligne de paiement (plan M2, §4.2).
 */
@CommandHandler(PlaceOrderCommand)
export class PlaceOrderHandler implements ICommandHandler<PlaceOrderCommand, PlaceOrderResult> {
  constructor(
    private readonly guard: OrderGuardReader,
    private readonly drafting: OrderDrafting,
    private readonly orders: OrderRepository,
    private readonly payments: CardPayments,
    private readonly cards: OrderCardRetrieval,
    private readonly events: DomainEventPublisher,
    private readonly waivers: OrderCutoffWaiverGate,
    private readonly clock: Clock,
    private readonly keys: OrderIdempotencyStore,
    private readonly reader: OrderReader,
    private readonly unitOfWork: UnitOfWork,
    private readonly voucherQuotes: LoyaltyVoucherQuoteReader,
    private readonly vouchers: LoyaltyVoucherRedemption,
    private readonly durable: DurablePublisher,
    private readonly intake: OrderIntake,
    private readonly cancellationDeadline: CustomerCancellationDeadline,
    private readonly consent: OrderMarketingConsent,
    private readonly commitments: PayerCommitmentRequirements,
    private readonly recipients: OrderRecipientReader,
    // Facultatif pour les doubles des suites ; Nest l'injecte toujours.
    private readonly externalOrderNumbers: ExternalOrderNumberPolicy = NO_EXTERNAL_ORDER_NUMBER,
    private readonly gifts: OrderGifts = NO_ORDER_GIFTS,
    private readonly separateChoices: SeparateInvoiceChoicePolicy = NO_SEPARATE_INVOICE_CHOICE,
  ) {}

  /**
   * **La clé d'abord, tout le reste ensuite.**
   *
   * Elle se réclame avant le mur de membre et avant la composition, et l'ordre
   * n'est pas négociable : l'intention Stripe est créée AVANT que la commande
   * soit persistée, donc un garde posé plus bas laisserait déjà passer une
   * seconde intention pour un double clic.
   *
   * Ce qui suit la réclamation est enveloppé : tout échec levé **avant**
   * l'écriture rend la clé, parce que le client doit pouvoir corriger et
   * renvoyer. Le critère est la POSITION, jamais la nature de l'erreur —
   * `DuplicateResourceError` est une erreur métier levée par la persistance,
   * donc de l'autre côté du point de non-retour.
   */
  async execute(command: PlaceOrderCommand): Promise<PlaceOrderResult> {
    const { payload } = command;
    const key = payload.idempotencyKey;
    const claim = await this.keys.claim(
      command.actorUserId,
      key,
      orderFingerprint(payload, command.companyId),
      this.clock.now(),
    );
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
      return await this.placeOnce(command);
    } catch (error) {
      // Rendue seulement si RIEN n'a été écrit. `placeOnce` ne laisse remonter
      // d'erreur qu'avant `orders.place` : à partir de là, la transaction a
      // tranché ce qui existe, et une clé rendue en ferait passer une seconde.
      await this.keys.release(command.actorUserId, key);
      throw error;
    }
  }

  /** La passation elle-même. Tout ce qui échoue ici l'a fait AVANT l'écriture. */
  private async placeOnce(command: PlaceOrderCommand): Promise<PlaceOrderResult> {
    const { payload, companyId } = command;

    // 🔴 **Ce contrôle a changé de rôle le 2026-09-08, et son ancien commentaire
    // mentait sur sa raison d'être.**
    //
    // Il disait « mur : rattachée à une entreprise ⇒ il faut en être membre ».
    // C'était vrai quand la société arrivait du CORPS de la requête : n'importe
    // qui pouvait en nommer une, et ce contrôle était le seul à s'y opposer.
    //
    // Elle vient maintenant du contexte, résolu par le guard **depuis les
    // rattachements** (`resolve-company.ts`). Sur le chemin HTTP, l'appartenance
    // est donc acquise avant d'arriver ici : ce contrôle ne peut plus refuser
    // quoi que ce soit, et le mur qu'il gardait est devenu inexprimable.
    //
    // Il RESTE, et pas par prudence vague : la commande s'exécute aussi hors
    // requête — le semis passe la société explicitement, et rien ne l'a
    // confrontée aux rattachements. C'est ce chemin-là qu'il protège désormais,
    // et lui seul. Le retirer rendrait possible une commande semée sous une
    // maison dont l'acheteur n'est pas.
    if (companyId !== null) {
      const role = await this.guard.roleOf(command.actorUserId, companyId);
      ensureOrderMember(role, companyId);
    }
    // La boutique fermée à la clientèle, une journée avant son premier jour
    // commandable (2026-10-28), ou des CGV cochées qui ne sont plus
    // en vigueur, un article hors de l'opération choisie pour les
    // particuliers, refusent ici, avant tout calcul : la clé est rendue, et un
    // rejeu d'une commande déjà passée (plus haut) passe toujours — elle a été
    // prise quand la boutique était ouverte et ses CGV acceptées.
    await this.intake.admit(
      companyId,
      { userId: command.actorUserId },
      payload.salesTerms,
      payload.requestedDeliveryDate,
      payload.lines.map((line) => line.sku),
    );

    // Le bon se LIT ici, sans rien engager : sa valeur entre dans le total, donc
    // dans l'intention Stripe. C'est la réservation, plus bas, qui tranche une
    // course (plan des points, C3).
    const voucher =
      payload.voucherId === undefined
        ? null
        : await this.voucherQuotes.quote(payload.voucherId, command.actorUserId, this.clock.now());
    const { order, waiverUsed } = await this.drafting.draft(
      // Derrière `@CurrentUser` : un `Principal` résolu en base (§ 13.7).
      {
        companyId,
        placedByUserId: command.actorUserId,
        placedByStaffId: null,
        buyerKind: REGISTERED_BUYER,
        // Un client ne passe jamais outre la limite d'un produit.
        exceedItemLimits: false,
      },
      payload,
      voucher,
      OrderLocale.ofOptional(payload.locale),
      "checkout",
    );
    // L'engagement budgétaire d'un payeur public (E2′) : refusé ici, avant
    // toute intention, s'il manque alors qu'il est exigé.
    await commitOrderBudget(order, payload.budgetCommitment, this.commitments);
    // La référence de commande du client (§ 2) : refusée ici, avant toute
    // intention, si la société qui commande n'en donne pas.
    await takeExternalOrderNumber(
      order,
      companyId,
      payload.externalOrderNumber,
      this.externalOrderNumbers,
    );
    // « Facturer cette commande à part » : refusé ici, avant toute intention.
    await takeSeparateInvoiceChoice(order, payload, {
      choices: this.separateChoices,
      requirements: this.commitments,
    });
    // Le délai d'annulation du réglage d'AUJOURD'HUI, celui que les CGV ont
    // rappelé : figé avant l'écriture (Hugo, 2026-10-26).
    await this.cancellationDeadline.fixOn(order);
    // Après toutes les gardes : elles ont jugé ce que le client a demandé (C5).
    await addProposedGift(this.gifts, order, payload, { companyId, at: this.clock.now() });
    // Le total vu, avant le règlement : aucune intention sans commande (T2).
    ensureTotalSeen(order.totalCents, payload.expectedTotalCents);

    const intent = await settleOrder(
      { guard: this.guard, payments: this.payments },
      order,
      companyId,
      payload.settlement,
      // L'acheteur connecté paie (le-pointage-stripe.md, § 7) ; le numéro
      // n'existe pas encore.
      async () =>
        orderCardLabel({
          channel: orderCardChannelOf(companyId),
          kind: "first",
          orderId: null,
          orderNumber: null,
          payer: await orderCardPayer(this.recipients, command.actorUserId),
        }),
    );
    const placed = await this.persist(command, order, intent, waiverUsed);

    // Fait de domaine, publié APRÈS persistance (on ne journalise pas une commande
    // qui n'a pas pris). Le journal croissance écoute ; l'échec d'un abonné ne
    // remonte pas ici (le recorder est best-effort).
    this.events.publish(
      new OrderPlacedEvent(
        placed.id,
        placed.orderNumber,
        command.actorUserId,
        companyId,
        order.totalCents,
        orderPretaxCents(order.amounts()),
        order.clientele,
      ),
    );

    // Décidé par `settleOrder` juste au-dessus, et persisté : l'agrégat le rend.
    const settlement = order.settlementRegime;
    if (intent === null) {
      return {
        id: placed.id,
        orderNumber: placed.orderNumber,
        settlement,
        ...(order.isInvoicedSeparately ? { separateInvoice: true } : {}),
      };
    }
    return {
      id: placed.id,
      orderNumber: placed.orderNumber,
      settlement,
      payment: {
        collection: intent.collection,
        amountCents: order.totalCents,
      },
    };
  }

  /**
   * **La commande, sa clé, et son bon, ensemble.**
   *
   * `transactionalPrisma` fait rejoindre les dépôts à la transaction ouverte
   * ici : il n'existe aucun instant où la commande est écrite et la clé ne
   * l'est pas — le seul état que ce dispositif ne survivrait pas. Le bon y
   * entre aussi (plan des points, C3) : réservé AVANT l'écriture de la
   * commande, sous le verrou de son titulaire. Une course perdue lève ici,
   * avant `orders.place` : rien n'est écrit, et la clé est rendue.
   *
   * Une commande sans règlement (`not_required` — un total que le bon couvre
   * entier) est définitive dès sa passation : son reliquat s'émet dans la même
   * transaction (C5). Les autres attendent le rattrapage de nuit.
   *
   * 🔴 Si la transaction échoue, l'intention déjà créée est rendue (`release`,
   * §11 bis, mineurs) : jamais confirmée, elle ne serait jamais débitée, mais
   * un bon disputé par deux onglets en rendrait l'orpheline courante.
   * `release` ne lève jamais. La ligne de paiement, elle, tombe avec la
   * transaction.
   */
  private async persist(
    command: PlaceOrderCommand,
    order: Order,
    intent: CardPaymentPreparation | null,
    waiverUsed: string | null,
  ): Promise<PlacedOrder> {
    const { actorUserId, payload } = command;
    const voucherId = payload.voucherId ?? null;
    try {
      return await this.unitOfWork.run(async () => {
        // La journée — ou, sur stock, la vitrine (plan du jour J, §12) —
        // d'abord, sous son verrou, avant le bon et la commande : l'arrêt du
        // plan ou la passation concurrente ne passent plus entre la
        // composition et l'écriture (lot O3, S5). Un refus ici annule
        // l'intention, plus bas.
        await this.drafting.holdSupply(order, payload.requestedDeliveryDate);
        // L'offre cadeau, sous son verrou, avant toute autre ligne : elle refuse
        // (409) si la place ou la quantité composée ne tient plus (C6).
        if (order.gift !== null) {
          await this.gifts.hold(order.gift, this.clock.now());
        }
        if (voucherId !== null) {
          await this.vouchers.reserve(voucherId, actorUserId, this.clock.now());
        }
        const written = await this.orders.place(order);
        // La dérogation se dépense avec la commande : une course perdue
        // annule l'une et l'autre.
        await this.spendWaiver(waiverUsed, written.id);
        if (intent !== null) {
          await this.payments.attach(orderCardSubject(written.id), intent.prepared, "first");
        }
        await this.keys.resolve(actorUserId, payload.idempotencyKey, written.id);
        // La case des offres, pour après la validation (C2, règle 21).
        this.consent.collect(written.id, command.consentBuyer, payload.marketingConsent);
        // La livraison situe l'adresse : un fait durable, écrit avec la commande (CA0).
        await this.durable.publish(new CommerceOrderPlacedFact(written.id).durableFact());
        if (voucherId !== null && intent === null) {
          await this.vouchers.settleRemainder(
            {
              voucherId,
              // La valeur faciale servie — TTC pour un particulier (R6).
              appliedCents: order.voucherFaceCents,
              order: { id: written.id, number: written.orderNumber },
            },
            this.clock.now(),
          );
        }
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
   * **Le rejeu** : la même commande, sans rien réécrire.
   *
   * La réponse est RE-DÉRIVÉE plutôt que relue d'une colonne. Le `clientSecret`
   * n'est pas chez nous et n'a rien à y faire — c'est déjà la règle de
   * `GetOrderPaymentHandler`, qui le redemande au prestataire plutôt que de le
   * laisser vieillir en base. Un aller-retour de plus, sur un chemin rare.
   *
   * Ni la dérogation ni l'événement de domaine ne repartent : la commande a
   * déjà consommé l'une et publié l'autre. Un rejeu ne recommence rien — pas
   * même l'adoption d'une intention d'avant le bloc `card-payment` (plan M2,
   * §4.6) : il la dit « à adopter », comme la page de règlement.
   *
   * @throws {OrderPaymentAwaitsAdoptionError} intention sans ligne de paiement.
   */
  private async replay(orderId: string): Promise<PlaceOrderResult> {
    const found = await this.reader.findById(orderId);
    if (found === null) {
      // Une clé résolue vers une commande introuvable est une incohérence de
      // base, pas un cas métier : mieux vaut le silence d'un rejeu sans
      // règlement qu'une réponse inventée.
      throw new OrderAlreadyInFlightError();
    }
    const { view, stripePaymentIntentId } = found;
    if (view.paymentStatus !== "pending" || stripePaymentIntentId === null) {
      return {
        id: view.id,
        orderNumber: view.orderNumber,
        settlement: view.settlement,
        ...(view.separateInvoice === undefined ? {} : { separateInvoice: true }),
      };
    }
    const intent = await this.cards.retrieveFirst(view.id);
    return {
      id: view.id,
      orderNumber: view.orderNumber,
      settlement: view.settlement,
      payment: {
        collection: intent.collection,
        amountCents: view.totalCents,
      },
    };
  }

  /**
   * Marque l'autorisation comme dépensée, s'il y en a eu une, dans la
   * transaction de la commande. L'échec n'est **pas** absorbé : une seule
   * décision ne laisse passer qu'une commande tardive.
   *
   * @throws {OrderCutoffWaiverSpentError} une autre passation l'a dépensée.
   */
  private async spendWaiver(waiverId: string | null, orderId: string): Promise<void> {
    if (waiverId === null) {
      return;
    }
    await this.waivers.consume(waiverId, orderId, this.clock.now());
  }
}
