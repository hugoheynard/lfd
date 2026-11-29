import type { DeliveryStopOrderState } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../platform/database/unit-of-work.js";
import { Clock } from "../../platform/time/clock.js";
import {
  DeliveryOrdersReader,
  DeliveryOrderStatesReader,
  StopAdjustmentDesk,
  type ResolvedStopAdjustment,
  type StopAdjustmentResolution,
} from "../channels/commerce/index.js";
import { DeclaredHandoverAttestor } from "../channels/handover/index.js";
import type { DeliveryRound } from "../domain/entities/delivery-round.js";
import { StopToResolveNotFoundError } from "../domain/errors/delivery-stop-adjustment-errors.js";
import { DeliveryRoundRepository } from "../domain/ports/delivery-round.repository.js";
import { StopRoundLocator } from "../domain/ports/stop-round.locator.js";
import { AfterTheFactBringBack } from "./after-the-fact-bring-back.js";

/** Où en est la commande d'un arrêt, et le numéro sous lequel la nommer. */
interface StopOrder {
  readonly state: DeliveryStopOrderState;
  readonly reference: string;
}

/**
 * **« Constater l'arrêt »** — l'implémentation du guichet de la livraison
 * pour les rattrapages de la comptabilité
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 13.2, § 18, § 19).
 *
 * Dans l'unité de travail de la comptabilité (il n'en ouvre pas, il la
 * rejoint) :
 *
 * 1. la tournée de l'arrêt, VERROUILLÉE — le verrou que prennent la remise à
 *    la porte et la décision du commercial (`loadForDecision` : sans mur de
 *    livreur, la comptabilité constate pour toutes les tournées) ;
 * 2. le commerce dit où en est la commande (annulée, retirée, à remettre) et
 *    son numéro — une lecture, sans verrou ;
 * 3. l'agrégat juge et clôt l'arrêt (`resolveAfterTheFact`, la seule exception
 *    à I8) ;
 * 4. selon l'issue : le retrait atteste la remise après coup — il verrouille
 *    alors la commande, APRÈS la tournée, l'ordre de la remise à la porte —,
 *    ou la décision « rapporter » s'écrit et le fait durable rend la garde au
 *    retrait (`AfterTheFactBringBack`) ; « déjà remise » et « commande
 *    annulée » ne font rien de plus que clore ;
 * 5. la tournée est écrite.
 *
 * Aucune preuve de porte n'est inventée. Le motif d'une issue sans remise vit
 * dans la trace de la comptabilité, pas ici.
 */
@Injectable()
export class ResolvingStopAdjustmentDesk extends StopAdjustmentDesk {
  constructor(
    private readonly locator: StopRoundLocator,
    private readonly rounds: DeliveryRoundRepository,
    private readonly states: DeliveryOrderStatesReader,
    private readonly orders: DeliveryOrdersReader,
    private readonly attestor: DeclaredHandoverAttestor,
    private readonly bringBack: AfterTheFactBringBack,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {
    super();
  }

  resolveAfterTheFact(
    stopId: string,
    staffUserId: string,
    resolution: StopAdjustmentResolution,
  ): Promise<ResolvedStopAdjustment> {
    return this.uow.run(async () => {
      const round = await this.lockedRoundOf(stopId);
      const order = await this.orderOf(round.resolvableOrderOf(stopId));
      const now = this.clock.now();
      // Lu AVANT la clôture : la décision « rapporter » se pose sur un arrêt ouvert.
      const stop = { label: order.reference, closed: false, returned: round.returnedAt !== null };
      const { shipment, departedAt } = round.resolveAfterTheFact(
        stopId,
        resolution.outcome,
        order,
        now,
      );
      const resolved: ResolvedStopAdjustment = {
        orderId: shipment.orderId,
        reference: order.reference,
        outcome: resolution.outcome,
        handedOverAt: null,
        timeKnown: true,
      };
      if (resolution.outcome === "handed_over") {
        const handover = await this.attestor.attestDeclared({
          orderId: shipment.orderId,
          by: staffUserId,
          handedOverAt: resolution.handedOverAt,
          reason: resolution.reason,
          departedAt,
        });
        await this.rounds.save(round);
        return { ...resolved, ...handover };
      }
      if (resolution.outcome === "brought_back") {
        await this.bringBack.record({ round, stopId, shipment, stop, staffUserId, at: now });
      }
      await this.rounds.save(round);
      return resolved;
    });
  }

  /** La tournée de l'arrêt, verrouillée ; un arrêt inconnu ou retiré est un 404. */
  private async lockedRoundOf(stopId: string): Promise<DeliveryRound> {
    const roundId = await this.locator.roundOf(stopId);
    const round = roundId === null ? null : await this.rounds.loadForDecision(roundId);
    if (round === null) {
      throw new StopToResolveNotFoundError();
    }
    return round;
  }

  /**
   * Où en est la commande au commerce. Une commande qu'il ne connaît plus se
   * lit « à remettre », comme à la clôture sans remise : rien ne la dit
   * retirée ni annulée, et une remise la refusera au retrait (sujet absent).
   */
  private async orderOf(orderId: string): Promise<StopOrder> {
    const states = await this.states.statesOf([orderId]);
    const facts = await this.orders.byIds([orderId]);
    const reference = facts[0]?.reference ?? "";
    return {
      state: states[0]?.state ?? "open",
      reference: reference === "" ? orderId : reference,
    };
  }
}
