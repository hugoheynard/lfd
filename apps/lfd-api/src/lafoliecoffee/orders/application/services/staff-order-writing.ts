import { orderPretaxCents } from "@lfd/money";

import { CommerceOrderPlacedFact } from "../../../../delivery/channels/commerce/index.js";
import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import type { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import type { ExceededItemLimit } from "../../../order-cutoffs/index.js";
import type { Order } from "../../domain/entities/order.js";
import { OrderPlacedEvent } from "../../domain/events/order-placed.event.js";
import type { OrderRepository, PlacedOrder } from "../../domain/ports/order.repository.js";
import { justifyItemLimitOverrides } from "../../domain/services/item-limit-overrides.js";
import {
  type ItemLimitOverridePorts,
  recordPlacementOverrides,
} from "./item-limit-override-recording.js";
import type { OrderDrafting } from "./order-drafting.service.js";
import { publishOrderOffered } from "./order-offering.js";

/** Ce que l'écriture d'une commande saisie par l'équipe touche. */
export interface StaffOrderWritingPorts extends ItemLimitOverridePorts {
  readonly drafting: Pick<OrderDrafting, "holdSupply">;
  readonly orders: OrderRepository;
  readonly unitOfWork: UnitOfWork;
  readonly durable: DurablePublisher;
  readonly events: DomainEventPublisher;
}

/**
 * Ce qu'un cas d'usage écrit avec la commande, dans SA transaction : au début,
 * avant la journée tenue ; puis la commande écrite, avant que la clé
 * d'intention se scelle. Un refus de l'un annule la commande.
 */
export interface StaffPlacementBinding {
  readonly beforePlace: () => Promise<void>;
  readonly afterPlace: (placed: PlacedOrder) => Promise<void>;
}

/** La saisie ordinaire : rien d'autre ne s'écrit avec la commande. */
export const ORDINARY_STAFF_PLACEMENT: StaffPlacementBinding = {
  beforePlace: () => Promise.resolve(),
  afterPlace: () => Promise.resolve(),
};

/** Les limites de produit passées, et pourquoi ; motif nul : aucune. */
export interface PassedLimits {
  readonly exceeded: readonly ExceededItemLimit[];
  readonly reason: string | null;
}

/**
 * Les limites passées et leur motif. À appeler avant toute écriture et tout
 * règlement : un refus ici ne crée aucun lien et rend la clé d'intention.
 *
 * @throws une limite passée sans motif.
 */
export function passedLimitsOf(
  order: Order,
  exceeded: readonly ExceededItemLimit[],
  reason: string | undefined,
): PassedLimits {
  return {
    exceeded,
    reason: justifyItemLimitOverrides(exceeded, reason, order.amounts().lines),
  };
}

/** La commande composée, réglée, et à qui elle est : prête à s'écrire. */
export interface StaffOrderToWrite {
  readonly order: Order;
  readonly staffUserId: string;
  readonly buyerUserId: string;
  /** `null` pour un particulier. */
  readonly companyId: string | null;
  readonly serviceDay: string | null;
  readonly passed: PassedLimits;
}

/** Ce qu'une clientèle ajoute à l'écriture commune, à la place que l'ordre lui donne. */
export interface StaffOrderWritingSteps<R> {
  readonly binding: StaffPlacementBinding;
  /** Écrit la commande autrement que seule — avec sa provenance ; absente : la commande. */
  readonly place?: (order: Order) => Promise<PlacedOrder>;
  /** Ce qui se dépense avec la commande, aussitôt écrite. */
  readonly spend?: (placed: PlacedOrder) => Promise<void>;
  /** Le moyen de paiement rattaché, avant que la commande s'annonce. */
  readonly attachPayment?: (placed: PlacedOrder) => Promise<void>;
  /** La réponse de la passation, celle que le rejeu rendra à l'identique. */
  readonly resultOf: (placed: PlacedOrder) => R;
  readonly seal: (result: R) => Promise<void>;
}

/**
 * **L'écriture d'une commande saisie par l'équipe**, une seule fois pour toutes les
 * clientèles : société, particulier réglé hors de chez nous, particulier offert.
 *
 * Une transaction, dans cet ordre : le cas d'usage d'abord, la journée (ou, sur stock, la
 * vitrine) tenue sous son verrou — l'arrêt du plan ou une passation concurrente ne passent
 * plus entre la composition et l'écriture —, la commande, les limites consignées, le fait
 * durable, le témoin d'une offre, ce que le cas d'usage écrit avec elle, puis la clé
 * d'intention scellée : une commande écrite a toujours sa clé résolue. L'événement de
 * domaine ne part qu'ensuite.
 */
export class StaffOrderWriting {
  constructor(private readonly ports: StaffOrderWritingPorts) {}

  async write<R>(entry: StaffOrderToWrite, steps: StaffOrderWritingSteps<R>): Promise<R> {
    const { placed, result } = await this.ports.unitOfWork.run(() => this.persist(entry, steps));
    this.announce(entry, placed);
    return result;
  }

  private async persist<R>(
    { order, staffUserId, buyerUserId, serviceDay, passed }: StaffOrderToWrite,
    steps: StaffOrderWritingSteps<R>,
  ): Promise<{ readonly placed: PlacedOrder; readonly result: R }> {
    const { ports } = this;
    await steps.binding.beforePlace();
    await ports.drafting.holdSupply(order, serviceDay);
    const placed = await (steps.place?.(order) ?? ports.orders.place(order));
    await steps.spend?.(placed);
    await recordPlacementOverrides(ports, {
      orderId: placed.id,
      staffUserId,
      serviceDay,
      ...passed,
    });
    await steps.attachPayment?.(placed);
    await ports.durable.publish(new CommerceOrderPlacedFact(placed.id).durableFact());
    await publishOrderOffered(ports.durable, order, placed, { buyerUserId, staffUserId });
    await steps.binding.afterPlace(placed);
    const result = steps.resultOf(placed);
    await steps.seal(result);
    return { placed, result };
  }

  /**
   * L'événement porte l'ACHETEUR, pas celui qui saisit : c'est ce client-là qui vient de
   * commander, et le journal croissance compte des clients. Qui a saisi est sur la
   * commande, où c'est une trace, pas un signal.
   */
  private announce(
    { order, buyerUserId, companyId }: StaffOrderToWrite,
    placed: PlacedOrder,
  ): void {
    this.ports.events.publish(
      new OrderPlacedEvent(
        placed.id,
        placed.orderNumber,
        buyerUserId,
        companyId,
        order.totalCents,
        orderPretaxCents(order.amounts()),
        order.clientele,
      ),
    );
  }
}
