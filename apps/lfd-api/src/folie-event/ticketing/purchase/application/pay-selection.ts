import type { FolieEventPaymentStartView } from "@lfd/folie-event-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { CardPayments } from "../../../../payment/channels/requests/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { TicketSigner } from "../../keys/domain/ticket-signer.js";
import { SelectionReader } from "../../selection/domain/ports/selection.reader.js";
import { SelectionSecrets } from "../../selection/domain/ports/selection-secrets.js";
import { assertSecretOpens } from "../../selection/application/selection-support.js";
import { SelectionExpiredError } from "../../selection/domain/selection-errors.js";
import type { SelectionState } from "../../selection/domain/selection.js";
import { PurchaseReader } from "../domain/ports/purchase.reader.js";
import {
  PurchaseAlreadyPaidError,
  PurchasePaidWithoutTicketsError,
} from "../domain/purchase-errors.js";
import type { PurchaseSnapshot } from "../domain/purchase.js";
import { PurchasePaymentStart } from "./purchase-payment-start.js";
import { FOLIE_EVENT_ORDER_SUBJECT_TYPE, purchaseLabel } from "./purchase-subject.js";

export class PaySelectionCommand {
  constructor(
    readonly selectionId: string,
    /** Le secret de la sélection ; `null` : l'en-tête manque. */
    readonly secret: string | null,
  ) {}
}

/**
 * **Payer sa sélection** (`plan-e4.md`, § 5.3 et § 13, point 1) : permis avant
 * l'échéance seulement, une fois. L'ordre est celui de la passation du
 * commerce :
 *
 * 1. transaction 1 — les gardes passent en cours de paiement, la commande naît ;
 * 2. `prepare` HORS transaction, sur le compte nommé de l'événement, pour sa
 *    société (`payment` vérifie le rattachement). Refusé malgré la vérification
 *    de la transaction 1, la sélection rouvre (`reopen`) et le refus remonte ;
 * 3. transaction 2 — `attach` rattache la ligne à la commande ; si elle tombe,
 *    `release` annule l'intention.
 *
 * Rejoué, il rend l'intention déjà rattachée, relue chez le prestataire, au
 * lieu d'en créer une autre.
 *
 * @sans-journal Geste anonyme d'un acheteur, sans auteur à nommer : la trace
 * est la commande elle-même et la ligne `payment.card_payment` qui naît avec
 * elle ; rien n'y est encaissé — l'encaissement arrive par le webhook.
 */
@CommandHandler(PaySelectionCommand)
export class PaySelectionHandler implements ICommandHandler<
  PaySelectionCommand,
  FolieEventPaymentStartView
> {
  constructor(
    private readonly selections: SelectionReader,
    private readonly secrets: SelectionSecrets,
    private readonly purchases: PurchaseReader,
    private readonly start: PurchasePaymentStart,
    private readonly cards: CardPayments,
    private readonly tokens: AccessTokens,
    private readonly signer: TicketSigner,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TicketingKeysMissingError} les clés manquent : rien n'est lu ni écrit.
   * @throws {SelectionNotFoundError} le secret n'ouvre pas la sélection.
   * @throws {SelectionExpiredError} l'échéance est passée, ou le paiement a été abandonné.
   * @throws {PurchaseAlreadyPaidError} la commande est déjà payée.
   * @throws {PurchasePaidWithoutTicketsError} payée sans place à donner, ou remboursée.
   * @throws {CardAccountNotReadyForEventError} le compte de l'événement n'est pas prêt.
   */
  async execute({ selectionId, secret }: PaySelectionCommand): Promise<FolieEventPaymentStartView> {
    // On ne débite personne sans pouvoir faire son billet, un paiement déjà engagé compris.
    this.tokens.assertReady();
    this.signer.assertReady();
    const seen = assertSecretOpens(this.secrets, await this.selections.byId(selectionId), secret);
    const existing = await this.purchases.ofSelection(selectionId);
    if (existing !== null && existing.cardPaymentId !== null) {
      return this.reread(existing, seen.state);
    }
    const at = this.clock.now();
    const { purchase, eventNumber } = await this.start.begin(seen.eventId, selectionId, at);
    if (purchase.cardPaymentId !== null) {
      return this.reread(purchase, seen.state);
    }
    const { prepared, collection } = await this.prepare(purchase, eventNumber);
    let attached: boolean;
    try {
      attached = await this.start.attach(purchase, prepared);
    } catch (error) {
      await this.cards.release(prepared);
      throw error;
    }
    if (attached) {
      return { purchaseId: purchase.id, amountCents: purchase.totalCents, collection };
    }
    await this.cards.release(prepared);
    const winner = await this.purchases.ofSelection(selectionId);
    return this.reread(winner ?? purchase, seen.state);
  }

  /** Refusée, `prepare` n'a créé aucune intention : les gardes repassent `held`. */
  private async prepare(purchase: PurchaseSnapshot, eventNumber: string) {
    try {
      return await this.cards.prepare(
        FOLIE_EVENT_ORDER_SUBJECT_TYPE,
        purchase.totalCents,
        purchase.legalEntityId,
        purchaseLabel(eventNumber, purchase.id),
        { account: purchase.cardAccount, legalEntityId: purchase.legalEntityId },
      );
    } catch (error) {
      await this.start.reopen(purchase);
      throw error;
    }
  }

  /** L'intention rattachée, relue chez le prestataire, sur le compte de sa ligne. */
  private async reread(
    purchase: PurchaseSnapshot,
    selection: SelectionState,
  ): Promise<FolieEventPaymentStartView> {
    if (purchase.state !== "open") {
      throw purchase.state === "paid"
        ? new PurchaseAlreadyPaidError()
        : new PurchasePaidWithoutTicketsError();
    }
    const paymentId = purchase.cardPaymentId;
    // Abandonné : l'intention est annulée chez le prestataire, les places rendues.
    if (paymentId === null || selection === "expired") {
      throw new SelectionExpiredError();
    }
    const { collection } = await this.cards.retrieve(paymentId);
    return { purchaseId: purchase.id, amountCents: purchase.totalCents, collection };
  }
}
