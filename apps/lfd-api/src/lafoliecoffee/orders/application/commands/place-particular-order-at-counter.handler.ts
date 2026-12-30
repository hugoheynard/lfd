import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EventPurchaseOrders } from "../../../../events/channels/commerce/index.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { CounterFichePromotionBuyer } from "../services/counter-fiche-promotion-buyer.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { ParticularStandingReader } from "../../../account/domain/ports/particular-standing.reader.js";
import { ThirdPartyAppChoices } from "../../../third-party-apps/index.js";
import { CustomerCancellationDeadline } from "../../cancellation/application/services/customer-cancellation-deadline.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ItemLimitOverrideRecorder } from "../../domain/ports/item-limit-override.recorder.js";
import { OrderRepository } from "../../domain/ports/order.repository.js";
import { ensureMayOffer } from "../services/order-offering.js";
import { OrderDrafting, PLACEMENT_POLICY } from "../services/order-drafting.service.js";
import { ShopTillParticularPlacement } from "../services/shop-till-particular-placement.js";
import {
  ensureMayOrderForEvent,
  eventSupplyBinding,
  eventSupplyOf,
} from "../services/event-supply-binding.js";
import {
  PARTICULAR_COUNTER_PLACEMENT_REPLAY,
  particularCounterPlacementIntent,
} from "./particular-counter-placement-intent.js";
import {
  PlaceParticularOrderAtCounterCommand,
  type PlaceParticularOrderAtCounterResult,
} from "./place-particular-order-at-counter.command.js";

/**
 * **La commande d'un particulier notée au comptoir, réglée à la caisse de la
 * boutique** (`commande-particulier-reglee-en-boutique.md`, § 4–5).
 *
 * La composition est celle du particulier dans son espace
 * (`prepareCounterParticularOrder`, partagée avec l'estimation) ; le
 * règlement n'est jamais une question : `Order.settleAtShopTill` pose
 * `not_required` et le lieu `shop_till`, dans {@link ShopTillParticularPlacement},
 * que la transformation d'un reliquat de particulier partage. Aucune intention de paiement, aucun
 * lien, aucun bon de fidélité. L'accusé de commande part par le fait durable
 * `CommerceOrderPlacedFact`, comme pour toute commande décidée à la passation.
 *
 * Partie du bon d'un événement (`billed_outside`), elle est jugée avant d'être composée,
 * puis rattachée au bon dans sa transaction : un refus de l'événement ne laisse aucune
 * commande.
 */
@CommandHandler(PlaceParticularOrderAtCounterCommand)
export class PlaceParticularOrderAtCounterHandler implements ICommandHandler<
  PlaceParticularOrderAtCounterCommand,
  PlaceParticularOrderAtCounterResult
> {
  private readonly placement: ShopTillParticularPlacement;

  constructor(
    particulars: ParticularStandingReader,
    drafting: OrderDrafting,
    orders: OrderRepository,
    events: DomainEventPublisher,
    unitOfWork: UnitOfWork,
    durable: DurablePublisher,
    private readonly intents: OncePerIntent,
    cancellationDeadline: CustomerCancellationDeadline,
    thirdPartyApps: ThirdPartyAppChoices,
    promotionBuyers: CounterFichePromotionBuyer,
    private readonly purchaseOrders: EventPurchaseOrders,
    overrides: ItemLimitOverrideRecorder,
    clock: Clock,
    ids: IdGenerator,
  ) {
    this.placement = new ShopTillParticularPlacement({
      particulars,
      drafting,
      promotionBuyers,
      orders,
      events,
      unitOfWork,
      durable,
      cancellationDeadline,
      thirdPartyApps,
      overrides,
      clock,
      ids,
    });
  }

  /**
   * **Une fois par intention** : la clé de l'écran est réclamée avant tout, et
   * se scelle dans la transaction qui écrit la commande. Un double clic rend
   * la commande déjà notée ; un refus levé avant l'écriture rend la clé.
   *
   * @throws {OfferNotPermittedError} la livraison offerte sans le droit d'offrir.
   * @throws {EventOrderNotPermittedError} la commande d'un événement sans le droit de l'écrire.
   * @throws {GestureInFlightError} la même clé est encore en vol.
   * @throws {IntentKeyReusedError} la clé a déjà noté un autre panier.
   */
  async execute(
    command: PlaceParticularOrderAtCounterCommand,
  ): Promise<PlaceParticularOrderAtCounterResult> {
    // Avant l'intention : un refus de droit ne consomme pas la clé de l'écran.
    ensureMayOffer(command.payload.offerDelivery === true, command.mayOfferDelivery);
    const supply = eventSupplyOf(command.payload);
    ensureMayOrderForEvent(supply, command.mayOrderForEvent);
    return this.intents.runSealed(
      particularCounterPlacementIntent(command.staffUserId, command.intentKey, command.payload),
      PARTICULAR_COUNTER_PLACEMENT_REPLAY,
      async (seal) => {
        if (supply !== null) {
          await this.purchaseOrders.judge(supply);
        }
        return this.placement.place(
          {
            staffUserId: command.staffUserId,
            payload: command.payload,
            exceedItemLimits: command.exceedItemLimits,
          },
          PLACEMENT_POLICY,
          eventSupplyBinding(this.purchaseOrders, supply, command.staffUserId),
          seal,
        );
      },
    );
  }
}
