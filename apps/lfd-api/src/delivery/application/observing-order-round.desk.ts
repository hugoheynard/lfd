import {
  instantToLocal,
  type DeliveryStopOrderState,
  type StopAdjustmentOutcome,
} from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../platform/database/unit-of-work.js";
import { Clock } from "../../platform/time/clock.js";
import {
  DeliveryOrdersReader,
  ObservedOrderRoundDesk,
  type ObservedOrder,
  type ObservedOrderRoundOutcome,
  type OrderObservation,
} from "../channels/commerce/index.js";
import type { DeliveryRound } from "../domain/entities/delivery-round.js";
import { DeliveryRoundRepository } from "../domain/ports/delivery-round.repository.js";
import { OrderStopLocator } from "../domain/ports/order-stop.locator.js";
import { observedRoundDispositionOf } from "../domain/services/observed-round-disposition.js";
import { referencesOf } from "./delivery-round-support.js";
import { ObservedOrderLeftOnRoundBell } from "./observed-order-left-on-round-bell.js";
import { ObservedStopRemoval } from "./observed-stop-removal.js";

/**
 * L'issue de la clôture après coup que dit chaque constat, et l'état de la
 * commande qu'elle suppose : le constat EST cet état — la commande est
 * annulée, ou retirée, dans la transaction même où l'arrêt se clôt.
 */
const CLOSING_OF: Readonly<
  Record<
    OrderObservation,
    { readonly outcome: StopAdjustmentOutcome; readonly state: DeliveryStopOrderState }
  >
> = {
  cancelled: { outcome: "order_cancelled", state: "cancelled" },
  received: { outcome: "already_handed_over", state: "handed_over" },
};

/** L'arrêt vivant de la commande et sa tournée, verrouillée. */
interface LockedStop {
  readonly round: DeliveryRound;
  readonly stopId: string;
}

/**
 * **Le constat range la tournée** — l'implémentation de
 * {@link ObservedOrderRoundDesk}. Dans l'unité de travail du constat (il la
 * rejoint), sous le verrou de la tournée (`loadForDecision`, sans mur de
 * livreur : la comptabilité constate pour toutes les tournées) :
 *
 * - tournée **partie** : l'arrêt se clôt par la clôture après coup de
 *   l'agrégat (« commande annulée », ou « déjà remise » : le retrait est
 *   enregistré par le constat lui-même) ;
 * - tournée **jamais partie, d'un jour passé** (jour de Paris de l'horloge) :
 *   elle ne partira plus — ses bacs sont déchargés, l'arrêt retiré
 *   ({@link ObservedStopRemoval}) ;
 * - tournée **du jour ou à venir, pas partie** : rien n'est touché — elle peut
 *   encore partir, et le bac est peut-être dans le camion ; la répartition est
 *   prévenue par la cloche après la validation.
 */
@Injectable()
export class ObservingOrderRoundDesk extends ObservedOrderRoundDesk {
  constructor(
    private readonly locator: OrderStopLocator,
    private readonly rounds: DeliveryRoundRepository,
    private readonly orders: DeliveryOrdersReader,
    private readonly removal: ObservedStopRemoval,
    private readonly bell: ObservedOrderLeftOnRoundBell,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {
    super();
  }

  observe(observed: ObservedOrder): Promise<ObservedOrderRoundOutcome> {
    return this.uow.run(async () => {
      const locked = await this.lockedStopOf(observed.orderId);
      if (locked === null) {
        return { kind: "none" };
      }
      const { round, stopId } = locked;
      const at = this.clock.now();
      const where = { vehicleName: round.vehicleName, serviceDay: round.serviceDay };
      const disposition = observedRoundDispositionOf(
        round.departedAt !== null,
        round.serviceDay,
        instantToLocal(at).day,
      );
      if (disposition === "close") {
        await this.close(round, stopId, observed, at);
        return { kind: "stop_closed", ...where };
      }
      if (disposition === "remove") {
        const unloadedBins = await this.removal.remove(round, stopId, observed.orderId, at);
        return { kind: "stop_removed", ...where, unloadedBins };
      }
      this.bell.ring({
        orderId: observed.orderId,
        reference: await this.referenceOf(observed.orderId),
        observation: observed.observation,
        ...where,
        at,
      });
      return { kind: "left_on_round", ...where };
    });
  }

  /**
   * Clôt l'arrêt d'une tournée partie, par la règle de la clôture après coup.
   * `received` n'y arrive pas aujourd'hui : le retrait refuse d'abord une
   * livraison passée par une tournée partie (`DELIVERY_AFTER_THE_FACT`), qui
   * se rattrape par « Constater l'arrêt ». Gardé pour que le guichet reste
   * total sur ses deux constats.
   */
  private async close(
    round: DeliveryRound,
    stopId: string,
    observed: ObservedOrder,
    at: Date,
  ): Promise<void> {
    const { outcome, state } = CLOSING_OF[observed.observation];
    const reference = await this.referenceOf(observed.orderId);
    round.resolveAfterTheFact(stopId, outcome, { state, reference }, at);
    await this.rounds.save(round);
  }

  /**
   * L'arrêt vivant de la commande, sa tournée VERROUILLÉE, puis relu dans
   * l'agrégat : un arrêt déplacé entre la lecture et le verrou est relocalisé
   * une fois — un déplacement n'arrive qu'au dépôt, et le verrou l'arrête.
   */
  private async lockedStopOf(orderId: string): Promise<LockedStop | null> {
    for (let attempt = 0; attempt < LOCATE_ATTEMPTS; attempt += 1) {
      const located = await this.locator.liveStopOf(orderId);
      if (located === null) {
        return null;
      }
      const round = await this.rounds.loadForDecision(located.roundId);
      if (round?.liveStops.some((stop) => stop.id === located.stopId) === true) {
        return { round, stopId: located.stopId };
      }
    }
    return null;
  }

  private async referenceOf(orderId: string): Promise<string> {
    return (await referencesOf(this.orders, [orderId])).get(orderId) ?? orderId;
  }
}

/** Une lecture, puis une relecture si l'arrêt a bougé avant le verrou. */
const LOCATE_ATTEMPTS = 2;
