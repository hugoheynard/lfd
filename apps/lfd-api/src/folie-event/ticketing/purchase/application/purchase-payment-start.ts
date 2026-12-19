import { Injectable } from "@nestjs/common";

import {
  CardPayments,
  type PreparedCardPayment,
} from "../../../../payment/channels/requests/index.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { EventLocks } from "../../../programme/channels/index.js";
import { RegistrationClosedError } from "../../registration/domain/registration-errors.js";
import { SelectionRepository } from "../../selection/domain/ports/selection.repository.js";
import {
  SelectionExpiredError,
  SelectionNotFoundError,
} from "../../selection/domain/selection-errors.js";
import { PurchaseReader } from "../domain/ports/purchase.reader.js";
import { PurchaseRepository } from "../domain/ports/purchase.repository.js";
import { Purchase, type PurchaseSnapshot } from "../domain/purchase.js";
import { orderSubject } from "./purchase-subject.js";

/** La commande de la sélection, et le repère de son événement pour le libellé. */
export interface StartedPurchase {
  readonly purchase: PurchaseSnapshot;
  readonly eventNumber: string;
}

/**
 * Les deux transactions de « payer » (`plan-e4.md`, § 5.3), autour de
 * `prepare` que le gestionnaire appelle HORS transaction :
 *
 * 1. {@link begin} — l'événement en partage, la sélection, ses gardes `held →
 *    paying`, la commande qui naît avec son total. Rejouée, elle rend la
 *    commande déjà née ;
 * 2. {@link attach} — l'événement, la commande verrouillée, la ligne de
 *    paiement rattachée chez `payment`. Si un autre « payer » l'a rattachée
 *    avant, rien n'est écrit : l'appelant libère son intention et relit celle
 *    qui existe.
 */
@Injectable()
export class PurchasePaymentStart {
  constructor(
    private readonly locks: EventLocks,
    private readonly selections: SelectionRepository,
    private readonly reader: PurchaseReader,
    private readonly purchases: PurchaseRepository,
    private readonly cards: CardPayments,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * @throws {RegistrationClosedError} la soirée est annulée.
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} le paiement est terminé.
   * @throws {EmptySelectionError} aucune place gardée.
   * @throws {PurchaseWithoutPriceError} des places gratuites seulement.
   * @throws {NoCardAccountForEventError} l'événement n'a pas de compte qui encaisse.
   */
  begin(eventId: string, selectionId: string, at: Date): Promise<StartedPurchase> {
    return this.unitOfWork.run(async () => {
      const event = await this.locks.share(eventId);
      if (event?.cancelled !== false) {
        throw new RegistrationClosedError("La vente de cette soirée est fermée.");
      }
      const selection = await this.selections.loadForUpdate(selectionId);
      if (selection === null) {
        throw new SelectionNotFoundError();
      }
      const existing = await this.reader.ofSelection(selectionId);
      if (existing !== null) {
        if (existing.cardPaymentId === null && at >= selection.snapshot().expiresAt) {
          throw new SelectionExpiredError();
        }
        return { purchase: existing, eventNumber: event.number };
      }
      const totalCents = selection.totalCents;
      selection.startPaying(at);
      const purchase = Purchase.open({
        id: this.ids.next(),
        selection: selection.snapshot(),
        totalCents,
        cardAccount: event.cardAccount,
        at,
      });
      await this.selections.save(selection);
      await this.purchases.add(purchase);
      return { purchase: purchase.snapshot(), eventNumber: event.number };
    });
  }

  /** @returns `false` : un autre « payer » a rattaché la sienne d'abord, rien n'est écrit. */
  attach(purchase: PurchaseSnapshot, prepared: PreparedCardPayment): Promise<boolean> {
    return this.unitOfWork.run(async () => {
      await this.locks.share(purchase.eventId);
      const locked = await this.purchases.loadForUpdate(purchase.id);
      if (locked === null || locked.snapshot().cardPaymentId !== null) {
        return false;
      }
      const attached = await this.cards.attach(orderSubject(purchase.id), prepared, "first");
      locked.attachPayment(attached.paymentId);
      await this.purchases.save(locked);
      return true;
    });
  }
}
