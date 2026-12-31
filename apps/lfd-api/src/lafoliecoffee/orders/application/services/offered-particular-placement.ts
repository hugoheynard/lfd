import type { OfferedParticularOrderPayload } from "@lfd/backoffice-contracts";

import type { ParticularStandingReader } from "../../../account/domain/ports/particular-standing.reader.js";
import type { CustomerCancellationDeadline } from "../../cancellation/application/services/customer-cancellation-deadline.js";
import type { Order } from "../../domain/entities/order.js";
import { OfferedOrderWithoutOfferError } from "../../domain/errors/order-offer-errors.js";
import { ensureTotalSeen } from "../../domain/services/seen-total.js";
import type { PlaceOfferedParticularOrderResult } from "../commands/place-offered-particular-order.command.js";
import { prepareOfferedParticularOrder } from "./offered-particular-order-preparation.js";
import type { CounterFichePromotionBuyer } from "./counter-fiche-promotion-buyer.js";
import type { DraftPolicy, OrderDrafting } from "./order-drafting.service.js";
import {
  passedLimitsOf,
  StaffOrderWriting,
  type StaffOrderWritingPorts,
  type StaffPlacementBinding,
} from "./staff-order-writing.js";

/** Ce que la passation offerte à un particulier lit et écrit. */
export interface OfferedParticularPlacementPorts extends StaffOrderWritingPorts {
  readonly particulars: ParticularStandingReader;
  readonly drafting: OrderDrafting;
  readonly promotionBuyers: Pick<CounterFichePromotionBuyer, "of">;
  readonly cancellationDeadline: CustomerCancellationDeadline;
}

/** Une commande offerte à un particulier : qui saisit, et le panier avec son motif. */
export interface OfferedParticularRequest {
  readonly staffUserId: string;
  readonly payload: OfferedParticularOrderPayload;
  /** Celui qui saisit peut-il passer outre la limite d'un produit ? Lu en base par la porte. */
  readonly exceedItemLimits: boolean;
}

/**
 * **La commande offerte à un particulier, une fois le droit jugé et
 * l'intention réclamée** (`la-commande-offerte.md`, § 2.5) — partagée par la
 * saisie (`PlaceOfferedParticularOrderHandler`) et la transformation d'un
 * reliquat de particulier (`documentation/commandes/reliquat/reliquat.md`, § 6.4), qui ne diffèrent que
 * par leur politique de composition et ce qu'elles écrivent avec la commande.
 *
 * Le délai d'annulation figé, le total vu (zéro), la valeur offerte, le
 * règlement différé (rien à encaisser), puis l'écriture commune
 * ({@link StaffOrderWriting}), qui publie le témoin `order.offered`.
 */
export class OfferedParticularPlacement {
  private readonly writing: StaffOrderWriting;

  constructor(private readonly ports: OfferedParticularPlacementPorts) {
    this.writing = new StaffOrderWriting(ports);
  }

  async place(
    request: OfferedParticularRequest,
    policy: DraftPolicy,
    binding: StaffPlacementBinding,
    seal: (result: PlaceOfferedParticularOrderResult) => Promise<void>,
  ): Promise<PlaceOfferedParticularOrderResult> {
    const { payload } = request;
    const { order, exceeded } = await prepareOfferedParticularOrder(
      {
        particulars: this.ports.particulars,
        drafting: this.ports.drafting,
        promotionBuyers: this.ports.promotionBuyers,
      },
      request.staffUserId,
      payload,
      "checkout",
      policy,
      request.exceedItemLimits,
    );
    // Avant toute écriture : une limite passée sans motif rend la clé d'intention.
    const passed = passedLimitsOf(order, exceeded, payload.itemLimitOverrideReason);
    // Le délai d'annulation du particulier, figé comme dans son espace.
    await this.ports.cancellationDeadline.fixOn(order);
    ensureTotalSeen(order.totalCents, payload.expectedTotalCents);
    const offeredTotalCents = offeredTotalCentsOf(order);
    // Offerte : rien à encaisser.
    order.deferPayment();

    return this.writing.write(
      {
        order,
        staffUserId: request.staffUserId,
        buyerUserId: payload.buyerUserId,
        companyId: null,
        serviceDay: payload.requestedDeliveryDate,
        passed,
      },
      {
        binding,
        seal,
        resultOf: (placed) => ({
          id: placed.id,
          orderNumber: placed.orderNumber,
          totalCents: order.totalCents,
          offeredTotalCents,
        }),
      },
    );
  }
}

/** La valeur offerte TTC, ou le refus d'écrire une offre que l'agrégat n'a pas reçue. */
function offeredTotalCentsOf(order: Order): number {
  if (order.offer === null) {
    throw new OfferedOrderWithoutOfferError();
  }
  return order.offer.value.totalCents;
}
