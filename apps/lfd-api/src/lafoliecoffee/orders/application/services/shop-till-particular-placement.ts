import type { CounterParticularOrderPayload } from "@lfd/backoffice-contracts";

import type { ParticularStandingReader } from "../../../account/domain/ports/particular-standing.reader.js";
import type { ThirdPartyAppChoices } from "../../../third-party-apps/index.js";
import type { CustomerCancellationDeadline } from "../../cancellation/application/services/customer-cancellation-deadline.js";
import type { Order } from "../../domain/entities/order.js";
import type { OutsideSettlement } from "../../domain/value-objects/outside-settlement.js";
import { ensureTotalSeen } from "../../domain/services/seen-total.js";
import { counterOutsideSettlementOf } from "./counter-outside-settlement.js";
import type { PlaceParticularOrderAtCounterResult } from "../commands/place-particular-order-at-counter.command.js";
import { prepareCounterParticularOrder } from "./counter-particular-order-preparation.js";
import type { CounterFichePromotionBuyer } from "./counter-fiche-promotion-buyer.js";
import type { DraftPolicy, OrderDrafting } from "./order-drafting.service.js";
import {
  passedLimitsOf,
  StaffOrderWriting,
  type StaffOrderWritingPorts,
  type StaffPlacementBinding,
} from "./staff-order-writing.js";

/** Ce que la passation réglée en boutique lit et écrit. */
export interface ShopTillParticularPlacementPorts extends StaffOrderWritingPorts {
  readonly particulars: ParticularStandingReader;
  readonly drafting: OrderDrafting;
  readonly promotionBuyers: Pick<CounterFichePromotionBuyer, "of">;
  readonly cancellationDeadline: CustomerCancellationDeadline;
  /** L'application tierce choisie à la saisie, lue dans la liste réglable. */
  readonly thirdPartyApps: ThirdPartyAppChoices;
}

/** Une commande de particulier notée par l'équipe : qui saisit, et le panier. */
export interface ShopTillParticularRequest {
  readonly staffUserId: string;
  readonly payload: CounterParticularOrderPayload;
  /** Celui qui saisit peut-il passer outre la limite d'un produit ? Lu en base par la porte. */
  readonly exceedItemLimits: boolean;
}

/**
 * **La commande d'un particulier réglée à la caisse de la boutique, une fois
 * l'intention réclamée** (`commande-particulier-reglee-en-boutique.md`,
 * § 4–5) — partagée par la saisie du comptoir
 * (`PlaceParticularOrderAtCounterHandler`) et la transformation d'un reliquat
 * de particulier (`documentation/commandes/reliquat/reliquat.md`, § 6.4), qui ne diffèrent que par leur
 * politique de composition et ce qu'elles écrivent avec la commande.
 *
 * Trois gestes qu'une copie finirait par oublier, et qui vivent donc ici
 * seulement : le délai d'annulation figé (`fixOn`), le total vu
 * (`ensureTotalSeen`) et le règlement hors de chez nous (`settleOutsideUs`,
 * qui pose `not_required` et le lieu choisi — la caisse de la boutique au
 * retrait quand la saisie n'en dit rien). Oublié, le dernier laisserait la
 * commande en carte `pending`.
 *
 * Puis l'écriture commune ({@link StaffOrderWriting}).
 */
export class ShopTillParticularPlacement {
  private readonly writing: StaffOrderWriting;

  constructor(private readonly ports: ShopTillParticularPlacementPorts) {
    this.writing = new StaffOrderWriting(ports);
  }

  async place(
    request: ShopTillParticularRequest,
    policy: DraftPolicy,
    binding: StaffPlacementBinding,
    seal: (result: PlaceParticularOrderAtCounterResult) => Promise<void>,
  ): Promise<PlaceParticularOrderAtCounterResult> {
    const { payload } = request;
    // Jugé avant toute composition : un nom d'application refusé ne coûte rien.
    const settlement = await counterOutsideSettlementOf(
      payload.settlement,
      this.ports.thirdPartyApps,
    );
    // Sans société, la composition ne consulte jamais le registre des
    // dérogations : `waiverUsed` vaut `null` et n'est pas lu.
    const { order, exceeded } = await prepareCounterParticularOrder(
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
    await this.settle(order, payload.expectedTotalCents, settlement);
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
        }),
      },
    );
  }

  /** Le délai d'annulation du particulier, le total vu, puis le règlement hors de chez nous. */
  private async settle(
    order: Order,
    expectedTotalCents: number,
    settlement: OutsideSettlement,
  ): Promise<void> {
    await this.ports.cancellationDeadline.fixOn(order);
    ensureTotalSeen(order.totalCents, expectedTotalCents);
    order.settleOutsideUs(settlement);
  }
}
