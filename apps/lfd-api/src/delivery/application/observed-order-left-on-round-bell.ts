import type { StaffPermission } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { AfterCommit } from "../../platform/database/after-commit.js";
import { BackgroundWork } from "../../platform/events/background-work.js";
import { StaffNotifier } from "../../staff/notifications/domain/ports/staff-notifier.js";
import type { OrderObservation } from "../channels/commerce/index.js";

/** Qui reçoit : ceux qui composent les tournées — retirer un arrêt est sous `delivery_rounds:write`. */
const AUDIENCE: StaffPermission = "delivery_rounds:write";

const KIND = "delivery.observed_order_on_round";
const RUNG = "delivery-observed-order-on-round-bell";

/** Ce que la cloche dit d'une commande constatée restée sur sa tournée. */
export interface ObservedOrderOnRoundNotice {
  readonly orderId: string;
  /** Le numéro de la commande ; son identifiant quand le commerce ne la connaît plus. */
  readonly reference: string;
  readonly observation: OrderObservation;
  readonly vehicleName: string;
  readonly serviceDay: string;
  readonly at: Date;
}

const WHAT: Readonly<Record<OrderObservation, string>> = {
  cancelled: "a été constatée annulée",
  received: "a été constatée reçue",
};

/**
 * **La cloche de la répartition : une commande constatée est encore sur une
 * tournée du jour ou à venir.** La tournée n'est pas partie et peut encore
 * l'être : la commande y reste signalée, et c'est la répartition qui la
 * retire à la main — son bac est peut-être déjà dans le camion.
 *
 * Sonne APRÈS la validation (`AfterCommit`) : un constat refusé ne prévient
 * personne. Un envoi qui échoue est journalisé par `BackgroundWork`. Clé par
 * commande et par constat : un double clic ne sonne qu'une fois.
 */
@Injectable()
export class ObservedOrderLeftOnRoundBell {
  constructor(
    private readonly notifier: StaffNotifier,
    private readonly afterCommit: AfterCommit,
    private readonly work: BackgroundWork,
  ) {}

  ring(notice: ObservedOrderOnRoundNotice): void {
    const staffNotice = {
      kind: KIND,
      subject: `Commande ${notice.reference} à retirer de sa tournée`,
      body:
        `La commande ${notice.reference} ${WHAT[notice.observation]}, mais elle est encore ` +
        `sur la tournée « ${notice.vehicleName} » du ${notice.serviceDay}, qui n'est pas ` +
        `partie. Retirez-la de la tournée (« Retirer de la tournée », dans les Tournées ; ` +
        `si son bac est chargé, « Décharger » d'abord, dans le Chargement).`,
      link: `/livraison/tournees?jour=${notice.serviceDay}`,
      idempotencyKey: `notification:${KIND}:${notice.orderId}:${notice.observation}`,
      occurredAt: notice.at,
      audience: AUDIENCE,
    };
    this.afterCommit.defer(() => this.work.track(this.notifier.notify([staffNotice]), RUNG), RUNG);
  }
}
