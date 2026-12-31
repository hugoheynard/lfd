import type { AdminOrderEstimateView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { OrderGuardReader } from "../../domain/ports/order-guard.reader.js";
import { CounterAccountCeilingCheck } from "../services/counter-account-ceiling-check.js";
import { OrderCutoffNotice } from "../services/order-cutoff-notice.service.js";
import { OrderDrafting, PLACEMENT_POLICY } from "../services/order-drafting.service.js";
import { ensureMayOffer } from "../services/order-offering.js";
import { ShelfCircuit } from "../services/shelf-circuit.service.js";
import { StaffOrderEstimation } from "../services/staff-order-estimation.js";
import { EstimateOrderForCustomerQuery } from "./estimate-order-for-customer.query.js";

export { amountsViewOf } from "./estimate-amounts-view.js";

/**
 * **L'estimation de la saisie de l'équipe** : la commande que
 * `PlaceOrderForCustomerHandler` passerait, composée par la MÊME préparation
 * sous la MÊME politique ({@link StaffOrderEstimation}), puis lue sans être
 * écrite (plan `documentation/commandes/passation/commande-passee-par-l-equipe.md`,
 * § 8). Une requête, au sens du §4 : elle n'écrit rien.
 */
@QueryHandler(EstimateOrderForCustomerQuery)
export class EstimateOrderForCustomerHandler implements IQueryHandler<
  EstimateOrderForCustomerQuery,
  AdminOrderEstimateView
> {
  private readonly estimation: StaffOrderEstimation;

  constructor(
    guard: OrderGuardReader,
    drafting: OrderDrafting,
    shelf: ShelfCircuit,
    cutoffNotice: OrderCutoffNotice,
    // Facultatif pour les doubles des suites ; Nest l'injecte toujours (§ 3.3).
    ceiling?: CounterAccountCeilingCheck,
  ) {
    this.estimation = new StaffOrderEstimation({
      guard,
      drafting,
      shelf,
      cutoffNotice,
      ...(ceiling === undefined ? {} : { ceiling }),
    });
  }

  /** @throws {OfferNotPermittedError} la livraison offerte sans le droit d'offrir. */
  async execute(query: EstimateOrderForCustomerQuery): Promise<AdminOrderEstimateView> {
    ensureMayOffer(query.payload.offerDelivery === true, query.mayOfferDelivery);
    return this.estimation.estimate(
      query.staffUserId,
      query.payload,
      query.exceedItemLimits,
      PLACEMENT_POLICY,
      query.chargesCounterAccounts,
    );
  }
}
