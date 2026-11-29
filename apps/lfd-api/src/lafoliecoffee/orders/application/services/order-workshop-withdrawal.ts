import { Injectable } from "@nestjs/common";

import { PackingWithdrawalDesk } from "../../../../packing/channels/commerce/index.js";
import {
  OrderWithdrawalDesk,
  ServiceDay,
  type DeskActor,
  type OrderWithdrawalAllowance,
} from "../../../../production/channels/commerce/index.js";
import { ObservedClosureRefusedError } from "../../cancellation/domain/errors/observed-cancellation-errors.js";
import { OrderNotCancellableError } from "../../cancellation/domain/errors/order-cancellation-errors.js";
import type { CancellationSubject } from "../../cancellation/domain/ports/cancellation-subject.reader.js";
import type { CancellationActor } from "../../cancellation/domain/services/cancellation-actor.js";
import type { CancellationAllowance } from "../../cancellation/domain/services/cancellation-allowance.js";
import type { CancellationBlock } from "../../cancellation/domain/services/order-cancellation.js";
import { goesThroughWorkshop } from "../../domain/value-objects/order-supply.js";

/**
 * **Retirer la commande des ateliers** — le fournil, puis le colisage (plan A1,
 * `documentation/commandes/annulation/plan-a1-retirer-une-commande-inscrite.md`,
 * § 2.1), dans l'unité de travail du noyau `OrderCancellation`, après le
 * verrou de la ligne `orders`. Extrait du noyau, qui orchestre l'annulation :
 * celui-ci dit seulement aux ateliers d'oublier la commande.
 *
 * 1. Le guichet du fournil, sous le verrou de la journée. Une livraison y va
 *    toujours sous `before_inscription` : on ne défait ni bac ni tournée.
 * 2. Inscrite et retirée après l'inscription : le guichet du colisage, sous le
 *    verrou de la feuille, puis du bac, puis de la réserve (§ 2.4).
 *
 * Sous `observed` — l'annulation constatée (`plan-pointage-avant-facture.md`,
 * § 30 S1) —, le fournil retire comme sous `before_packing`, livraison
 * comprise, et le colisage FERME la feuille sans rendre la réserve
 * (`PackingWithdrawalDesk.closeUndelivered`), bac fermé compris.
 *
 * Tout refus lève {@link OrderNotCancellableError}, ou
 * {@link ObservedClosureRefusedError} pour l'annulation constatée : l'appelant
 * défait la transaction, retrait au fournil compris.
 */
@Injectable()
export class OrderWorkshopWithdrawal {
  constructor(
    private readonly bakery: OrderWithdrawalDesk,
    private readonly packing: PackingWithdrawalDesk,
  ) {}

  /**
   * @returns `true` si la commande était inscrite et que les deux ateliers
   *   l'ont retirée — le fait `order.cancelled` le dit (`afterInscription`,
   *   lot A1.3).
   * @throws {OrderNotCancellableError} inscrite, livraison après l'arrêt, bac fermé, bac de livraison.
   */
  async withdraw(
    locked: CancellationSubject,
    allowance: CancellationAllowance,
    actor: CancellationActor,
  ): Promise<boolean> {
    // Sans jour de service, une commande n'est jamais producible (`planWhere`
    // lit `requested_delivery_date`) : il n'y a rien à retirer. Une commande
    // prise sur la vitrine non plus : elle n'a jamais été inscrite, et son
    // guichet prendrait le verrou de la journée, que le circuit du jour J ne
    // tient jamais (plan du jour J, §12, lot L4).
    if (locked.serviceDay === null || !goesThroughWorkshop(locked.supply)) {
      return false;
    }
    const day = locked.serviceDay;
    const outcome = await this.bakery.withdraw(
      ServiceDay.of(day),
      locked.orderId,
      bakeryAllowanceOf(locked, allowance),
      deskActorOf(actor),
    );
    switch (outcome) {
      case "withdrawn":
        return false;
      case "inscribed":
        throw new OrderNotCancellableError(
          locked.orderId,
          inscribedBlockOf(locked, allowance, day),
        );
      case "withdrawn_after_inscription":
        await this.withdrawFromPacking(locked.orderId, day, actor, allowance);
        return true;
    }
  }

  private async withdrawFromPacking(
    orderId: string,
    day: string,
    actor: CancellationActor,
    allowance: CancellationAllowance,
  ): Promise<void> {
    switch (allowance.allowance) {
      case "before_inscription":
      case "before_packing":
        return this.withdrawSheet(orderId, day, actor);
      case "observed":
        return this.closeUndelivered(orderId, day, actor);
    }
  }

  private async withdrawSheet(
    orderId: string,
    day: string,
    actor: CancellationActor,
  ): Promise<void> {
    const outcome = await this.packing.withdraw(day, orderId, authorOf(actor));
    switch (outcome) {
      case "withdrawn":
        return;
      case "packed":
      case "delivery_bin":
        throw new OrderNotCancellableError(orderId, { kind: outcome });
    }
  }

  private async closeUndelivered(
    orderId: string,
    day: string,
    actor: CancellationActor,
  ): Promise<void> {
    const outcome = await this.packing.closeUndelivered(day, orderId, authorOf(actor));
    switch (outcome) {
      case "withdrawn":
        return;
      case "delivery_bin_loaded":
      case "counted_sheet":
        throw new ObservedClosureRefusedError(orderId, { kind: outcome });
    }
  }
}

/**
 * Jusqu'où le fournil retire. Une livraison ne va jamais au-delà de
 * l'inscription (plan A1, § 1 point 3) — sauf constatée : elle ne partira
 * jamais, et ce sont le colisage et la livraison qui disent, sous leurs
 * verrous, si son bac se défait.
 */
function bakeryAllowanceOf(
  locked: CancellationSubject,
  allowance: CancellationAllowance,
): OrderWithdrawalAllowance {
  switch (allowance.allowance) {
    case "before_inscription":
      return "before_inscription";
    case "before_packing":
      return locked.fulfillmentMethod === "delivery" ? "before_inscription" : "before_packing";
    case "observed":
      return "before_packing";
  }
}

/** Le refus « inscrite » : une livraison sous `before_packing` dit « après l'arrêt ». */
function inscribedBlockOf(
  locked: CancellationSubject,
  allowance: CancellationAllowance,
  day: string,
): CancellationBlock {
  switch (allowance.allowance) {
    case "before_packing":
      return locked.fulfillmentMethod === "delivery"
        ? { kind: "delivery_after_plan", day }
        : { kind: "inscribed", day };
    case "before_inscription":
    case "observed":
      return { kind: "inscribed", day };
  }
}

/**
 * L'auteur que le fournil garde sur la version du plan : la fiche staff, ou
 * la seule nature d'un client — son identifiant ne passe pas au fournil.
 */
function deskActorOf(actor: CancellationActor): DeskActor {
  return actor.kind === "staff"
    ? { kind: "staff", staffId: actor.staffUserId }
    : { kind: actor.kind };
}

/** L'auteur recopié sur les contenants annulés : la fiche staff, ou le client. */
function authorOf(actor: CancellationActor): string {
  switch (actor.kind) {
    case "staff":
      return actor.staffUserId;
    case "customer":
    case "guest":
      return actor.userId;
  }
}
