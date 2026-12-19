import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PurchaseReader } from "../../purchase/domain/ports/purchase.reader.js";
import { TeamPurchaseNotFoundError } from "../../purchase/domain/purchase-errors.js";
import { GuestDesk, type GuestFact } from "../../shared/application/guest-desk.js";
import { PurchaseRefunds, type RefundMade } from "./purchase-refunds.js";

export class RefundPurchaseCommand {
  constructor(
    readonly purchaseId: string,
    /** Les billets rendus ; vide pour une commande payée sans billets. */
    readonly ticketIds: readonly string[],
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

const REFUNDED = "folie_event_purchase.refunded";
const PURCHASE_SUBJECT = "folie_event_purchase";

/**
 * **L'équipe rembourse** (`plan-e5.md`, § 6.2), sous le droit
 * `folie_event_refunds` : des billets d'une commande payée, billet par billet,
 * ou une commande payée sans place. Une fois par intention — le geste crée une
 * décision et une demande d'argent, un double clic n'en fait pas deux.
 *
 * Le mur est relu avant le verrou : une commande d'une société que la
 * personne ne gère pas répond comme une commande inconnue. Le fait
 * `folie_event_purchase.refunded` s'inscrit dans la même transaction.
 */
@CommandHandler(RefundPurchaseCommand)
export class RefundPurchaseHandler implements ICommandHandler<RefundPurchaseCommand, void> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly reader: PurchaseReader,
    private readonly refunds: PurchaseRefunds,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TeamPurchaseNotFoundError} la commande n'existe pas, ou est hors du mur.
   * @throws {PurchaseNotRefundableError} rien à rendre par ce geste.
   * @throws {RefundTicketNotInPurchaseError} un billet demandé n'est pas de la commande.
   * @throws {TicketAlreadyRefundedError} un billet est déjà remboursé.
   * @throws {TicketAlreadyUsedError} un billet est entré.
   * @throws {RefundTicketsChangedError} un billet a changé pendant le geste.
   */
  execute(command: RefundPurchaseCommand): Promise<void> {
    const { purchaseId, ticketIds, staffUserId, intentKey } = command;
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-event.purchase.refund",
        subject: intentSubject("folie-event-refund", purchaseId, [...ticketIds].sort()),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.refund(command, seal),
    );
  }

  private async refund(
    { purchaseId, ticketIds, staffUserId }: RefundPurchaseCommand,
    seal: (result: void) => Promise<void>,
  ): Promise<void> {
    const scope = await this.desk.scopeOf(staffUserId);
    const seen = await this.reader.byId(purchaseId);
    if (seen === null || !scope.legalEntityIds.includes(seen.legalEntityId)) {
      throw new TeamPurchaseNotFoundError();
    }
    const at = this.clock.now();
    await this.desk.write(async () => {
      const made = await this.refunds.refund({ purchaseId, ticketIds, staffUserId, at });
      await seal();
      return factOf(made);
    });
  }
}

/** La commande par le repère de son événement, le montant et la portée ; jamais qui l'a payée. */
function factOf({ decision, eventNumber }: RefundMade): GuestFact {
  const { purchaseId, legalEntityId, eventId, reason, scope, lines } = decision.snapshot();
  return {
    type: REFUNDED,
    subjectType: PURCHASE_SUBJECT,
    subjectId: purchaseId,
    subjectLabel: eventNumber,
    legalEntityId,
    details: {
      eventId,
      decisionId: decision.id,
      reason,
      scope,
      tickets: lines.length,
      amountCents: decision.rendersRemainder ? null : decision.amountCents,
    },
  };
}
