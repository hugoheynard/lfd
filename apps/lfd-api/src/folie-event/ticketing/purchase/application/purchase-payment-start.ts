import { Injectable } from "@nestjs/common";

import {
  CardAccountsOfEntity,
  CardPayments,
  type PreparedCardPayment,
} from "../../../../payment/channels/requests/index.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { EventLocks, type LockedEvent } from "../../../programme/channels/index.js";
import { RegistrationClosedError } from "../../registration/domain/registration-errors.js";
import { funnelPassages } from "../../funnel/domain/funnel-step.js";
import { BuyerNotInvoiceableError } from "../../invoices/domain/invoice-errors.js";
import { BuyerInvoicing } from "../../invoices/domain/ports/buyer-invoicing.js";
import { purchaseInvoiceBuyer } from "../../invoices/domain/purchase-invoice-buyer.js";
import { FunnelTally } from "../../funnel/domain/ports/funnel-tally.js";
import { SelectionRepository } from "../../selection/domain/ports/selection.repository.js";
import type { Selection } from "../../selection/domain/selection.js";
import {
  SelectionExpiredError,
  SelectionNotFoundError,
} from "../../selection/domain/selection-errors.js";
import { SalesTermsDesk } from "../../terms/application/sales-terms-desk.js";
import { PurchaseReader } from "../domain/ports/purchase.reader.js";
import { PurchaseRepository } from "../domain/ports/purchase.repository.js";
import { CardAccountNotReadyForEventError } from "../domain/purchase-errors.js";
import { Purchase, type PurchaseSnapshot } from "../domain/purchase.js";
import { orderSubject } from "./purchase-subject.js";

/** La commande de la sélection, et le repère de son événement pour le libellé. */
export interface StartedPurchase {
  readonly purchase: PurchaseSnapshot;
  readonly eventNumber: string;
}

/**
 * Les transactions de « payer » (`plan-e4.md`, § 5.3), autour de `prepare`
 * que le gestionnaire appelle HORS transaction :
 *
 * 1. {@link begin} — l'événement en partage, la commande, la sélection, ses
 *    gardes `held → paying`, la commande qui naît (ou reprend) avec son total.
 *    Le compte de l'événement est vérifié prêt chez `payment` avant toute
 *    écriture : refusé, rien ne change. L'étape `paying` du parcours (§ 5.7)
 *    se compte ici, au passage seulement ;
 * 2. {@link attach} — l'événement, la commande verrouillée, la ligne de
 *    paiement rattachée chez `payment`. Si un autre « payer » l'a rattachée
 *    avant, rien n'est écrit : l'appelant libère son intention et relit celle
 *    qui existe ;
 * 3. {@link reopen} — `prepare` a été refusé : la sélection rouvre, la
 *    commande reste ouverte sans paiement et reprendra son total au prochain
 *    « payer ».
 */
@Injectable()
export class PurchasePaymentStart {
  constructor(
    private readonly locks: EventLocks,
    private readonly selections: SelectionRepository,
    private readonly reader: PurchaseReader,
    private readonly purchases: PurchaseRepository,
    private readonly cards: CardPayments,
    private readonly accounts: CardAccountsOfEntity,
    private readonly tally: FunnelTally,
    private readonly buyerInvoicing: BuyerInvoicing,
    private readonly terms: SalesTermsDesk,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * @throws {RegistrationClosedError} la soirée est annulée.
   * @throws {SelectionExpiredError} l'échéance est passée.
   * @throws {SelectionClosedError} le paiement est terminé.
   * @throws {EmptySelectionError} aucune place gardée.
   * @throws {PurchaseWithoutPriceError} des places gratuites seulement.
   * @throws {BillingDetailsRequiredError} une place payante, sans adresse de facturation.
   * @throws {BuyerNotInvoiceableError} la facture de cet acheteur ne pourrait pas s'émettre.
   * @throws {TermsNotAcceptedError} une place payante, sans la case des conditions.
   * @throws {TermsChangedError} elles ont changé depuis la case.
   * @throws {SalesTermsMissingError} la société n'a pas de CGV publiées.
   * @throws {NoCardAccountForEventError} l'événement n'a pas de compte qui encaisse.
   * @throws {CardAccountNotReadyForEventError} ce compte n'est pas prêt pour la société.
   */
  begin(eventId: string, selectionId: string, at: Date): Promise<StartedPurchase> {
    return this.unitOfWork.run(async () => {
      const event = await this.locks.share(eventId);
      if (event?.cancelled !== false) {
        throw new RegistrationClosedError("La vente de cette soirée est fermée.");
      }
      const seen = await this.reader.ofSelection(selectionId);
      const existing = seen === null ? null : await this.purchases.loadForUpdate(seen.id);
      const selection = await this.selections.loadForUpdate(selectionId);
      if (selection === null) {
        throw new SelectionNotFoundError();
      }
      if (existing !== null && existing.snapshot().cardPaymentId !== null) {
        return { purchase: existing.snapshot(), eventNumber: event.number };
      }
      if (existing !== null && selection.snapshot().state === "paying") {
        if (at >= selection.snapshot().expiresAt) {
          throw new SelectionExpiredError();
        }
        return { purchase: existing.snapshot(), eventNumber: event.number };
      }
      await this.assertAccountReady(event);
      await this.assertInvoiceable(event, selection, existing);
      await this.assertTerms(selection);
      const purchase = await this.startPaying(event, selection, existing, at);
      return { purchase, eventNumber: event.number };
    });
  }

  /**
   * `prepare` a été refusé : aucune intention n'existe, la sélection rouvre
   * (`paying → open`, gardes `paying → held`). Une transaction courte, sans
   * réseau ; rien ne change si un paiement a été rattaché entre-temps.
   */
  reopen(purchase: PurchaseSnapshot): Promise<void> {
    return this.unitOfWork.run(async () => {
      await this.locks.share(purchase.eventId);
      const locked = await this.purchases.loadForUpdate(purchase.id);
      if (locked === null || locked.snapshot().cardPaymentId !== null) {
        return;
      }
      const selection = await this.selections.loadForUpdate(purchase.selectionId);
      if (selection !== null && selection.reopenPayment() !== null) {
        await this.selections.save(selection);
      }
    });
  }

  /** Le compte que l'événement nomme, prêt chez `payment` pour la société de l'événement. */
  private async assertAccountReady(event: LockedEvent): Promise<void> {
    if (event.cardAccount === null) {
      return; // Purchase.open refuse, avec son propre mot.
    }
    const ready = await this.accounts.of(event.legalEntityId);
    if (!ready.includes(event.cardAccount)) {
      throw new CardAccountNotReadyForEventError();
    }
  }

  /**
   * La facture de cet acheteur pourra-t-elle s'émettre (`plan-e5.md`,
   * § 12.5) ? Jugé avant d'engager l'argent ; une sélection sans adresse est
   * refusée par l'agrégat, plus loin, dans ses mots.
   */
  private async assertInvoiceable(
    event: LockedEvent,
    selection: Selection,
    existing: Purchase | null,
  ): Promise<void> {
    const { billing, name } = selection.snapshot();
    if (billing === null || selection.totalCents === 0) {
      return;
    }
    const buyer = purchaseInvoiceBuyer(existing?.id ?? selection.id, name, billing);
    const refusals = await this.buyerInvoicing.refusalsOf(event.legalEntityId, buyer);
    if (refusals.length > 0) {
      throw new BuyerNotInvoiceableError(refusals);
    }
  }

  /**
   * Ce que l'acheteur a coché vaut-il encore ? Tant qu'aucun paiement n'est rattaché seulement :
   * au-delà, il a payé sous la version qu'il a lue, et un rechargement ne redemande rien.
   */
  private async assertTerms(selection: Selection): Promise<void> {
    const { terms, legalEntityId, eventId } = selection.snapshot();
    if (selection.totalCents > 0) {
      await this.terms.assertInForce(terms, legalEntityId, eventId);
    }
  }

  /** Les gardes passent `paying` ; la commande naît, ou reprend le total de la sélection. */
  private async startPaying(
    event: LockedEvent,
    selection: Selection,
    existing: Purchase | null,
    at: Date,
  ): Promise<PurchaseSnapshot> {
    const totalCents = selection.totalCents;
    selection.startPaying(at);
    const purchase =
      existing ??
      Purchase.open({
        id: this.ids.next(),
        selection: selection.snapshot(),
        totalCents,
        cardAccount: event.cardAccount,
        at,
      });
    if (existing !== null) {
      existing.reprice(totalCents, event.cardAccount, selection.snapshot().terms);
    }
    await this.selections.save(selection);
    const { eventId, holds } = selection.snapshot();
    const paying = holds.filter(({ state }) => state === "paying").map((hold) => hold.sessionId);
    await this.tally.count(
      funnelPassages({ legalEntityId: event.legalEntityId, eventId }, paying, "paying", at),
    );
    if (existing !== null) {
      await this.purchases.save(purchase);
    } else {
      await this.purchases.add(purchase);
    }
    return purchase.snapshot();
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
