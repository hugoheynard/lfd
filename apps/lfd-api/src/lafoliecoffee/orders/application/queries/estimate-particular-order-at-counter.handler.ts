import type { AdminOrderEstimateView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";
import { CounterFichePromotionBuyer } from "../services/counter-fiche-promotion-buyer.js";

import { ParticularStandingReader } from "../../../account/domain/ports/particular-standing.reader.js";
import { EventPurchaseOrders } from "../../../../events/channels/commerce/index.js";
import { ThirdPartyAppChoices } from "../../../third-party-apps/index.js";
import { withCatalogueSnapshot } from "../../../catalog/application/catalogue-snapshot-scope.js";
import { ensureMayOrderForEvent, eventSupplyOf } from "../services/event-supply-binding.js";
import { counterOutsideSettlementOf } from "../services/counter-outside-settlement.js";
import { prepareCounterParticularOrder } from "../services/counter-particular-order-preparation.js";
import { OrderCutoffNotice } from "../services/order-cutoff-notice.service.js";
import { ensureMayOffer } from "../services/order-offering.js";
import { OrderDrafting, PLACEMENT_POLICY } from "../services/order-drafting.service.js";
import { estimateParticularOrder } from "../services/particular-order-estimation.js";
import { EstimateParticularOrderAtCounterQuery } from "./estimate-particular-order-at-counter.query.js";

/**
 * **L'estimation de la commande d'un particulier notée au comptoir** : la
 * commande que `PlaceParticularOrderAtCounterHandler` passerait, composée par
 * la même préparation, puis lue sans être écrite — la vue de l'estimation de
 * la saisie pro (`AdminOrderEstimateView`), pour un seul vocabulaire à l'écran.
 *
 * Un refus de la composition revient comme `refusal`, avec les mots de la
 * passation ; la fiche choisie qui n'est pas un particulier reste une erreur,
 * comme à la passation ; le règlement choisi et le bon de l'événement sont jugés de même. Aucun avertissement : ni vitrine (la commande est
 * fabriquée), ni crédit (rien ne se règle chez nous).
 */
@QueryHandler(EstimateParticularOrderAtCounterQuery)
export class EstimateParticularOrderAtCounterHandler implements IQueryHandler<
  EstimateParticularOrderAtCounterQuery,
  AdminOrderEstimateView
> {
  constructor(
    private readonly particulars: ParticularStandingReader,
    private readonly drafting: OrderDrafting,
    private readonly cutoffNotice: OrderCutoffNotice,
    private readonly thirdPartyApps: ThirdPartyAppChoices,
    private readonly promotionBuyers: CounterFichePromotionBuyer,
    private readonly purchaseOrders: EventPurchaseOrders,
  ) {}

  /** Le catalogue lu dans l'instantané : l'estimation chiffre, la passation fait foi. */
  async execute(query: EstimateParticularOrderAtCounterQuery): Promise<AdminOrderEstimateView> {
    ensureMayOffer(query.payload.offerDelivery === true, query.mayOfferDelivery);
    const supply = eventSupplyOf(query.payload);
    ensureMayOrderForEvent(supply, query.mayOrderForEvent);
    // Le règlement est jugé comme à la passation : un nom d'application refusé
    // l'est dès l'estimation, avant que l'équipe ne valide.
    await counterOutsideSettlementOf(query.payload.settlement, this.thirdPartyApps);
    if (supply !== null) {
      await this.purchaseOrders.judge(supply);
    }
    return withCatalogueSnapshot(() =>
      estimateParticularOrder(
        () =>
          prepareCounterParticularOrder(
            {
              particulars: this.particulars,
              drafting: this.drafting,
              promotionBuyers: this.promotionBuyers,
            },
            query.staffUserId,
            query.payload,
            "estimate",
            PLACEMENT_POLICY,
            query.exceedItemLimits,
          ),
        this.cutoffNotice,
        query.payload,
        query.exceedItemLimits,
      ),
    );
  }
}
