import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventLocks, OpenSessions } from "../../../programme/channels/index.js";
import { AccessTokens } from "../../keys/domain/access-tokens.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { PurchaseLocks } from "../../purchase/application/purchase-locks.js";
import { TermsOfUseDesk } from "../../terms/application/terms-of-use-desk.js";
import { HolderTicketsReader } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { TicketCodes } from "../../tickets/domain/ports/ticket-codes.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { holderOfTicket } from "../../tickets/domain/ticket-holder.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import { TicketTransferReader } from "../domain/ports/ticket-transfer.reader.js";
import { TicketTransferRepository } from "../domain/ports/ticket-transfer.repository.js";
import { TransferOfferClosedError, TransferOfferNotFoundError } from "../domain/transfer-errors.js";

export class AcceptTransferCommand {
  constructor(
    /** Le jeton du lien reçu ; il ouvrira ensuite le billet. */
    readonly accessToken: string | null,
    /** La version des CGU affichée à côté de la case ; `null` : pas cochée. */
    readonly termsVersionId: string | null,
  ) {}
}

/**
 * **Accepter un billet** (`plan-e6.md`, § 5) : l'ancien passe annulé (motif
 * `transferred`), un neuf naît au nom du destinataire, et chacun reçoit son
 * e-mail. La place ne bouge pas, l'argent non plus : la commande garde le
 * billet, et une soirée annulée rembourse qui a payé.
 *
 * L'ordre des verrous : l'événement en partage, la commande, l'offre, le
 * billet. L'annulation est conditionnelle : si l'équipe, la porte ou un report
 * est passé avant, rien ne s'écrit. Accepter deux fois ne fait rien de plus.
 *
 * @sans-journal Geste anonyme d'un destinataire : la trace est la cession, et le
 * billet neuf qui la désigne.
 */
@CommandHandler(AcceptTransferCommand)
export class AcceptTransferHandler implements ICommandHandler<AcceptTransferCommand, void> {
  constructor(
    private readonly tokens: AccessTokens,
    private readonly reader: TicketTransferReader,
    private readonly tickets: TicketRepository,
    private readonly events: EventLocks,
    private readonly purchases: PurchaseLocks,
    private readonly sessions: OpenSessions,
    private readonly transfers: TicketTransferRepository,
    private readonly codes: TicketCodes,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
    private readonly terms: TermsOfUseDesk,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TransferOfferNotFoundError} le jeton n'ouvre aucune offre.
   * @throws {TransferOfferClosedError} reprise, ou le billet a changé.
   * @throws {TermsNotAcceptedError} la case des CGU n'est pas cochée.
   * @throws {TermsChangedError} elles ont changé depuis.
   * @throws {SessionStartedError} la séance a commencé.
   */
  async execute({ accessToken, termsVersionId }: AcceptTransferCommand): Promise<void> {
    const holder = accessToken === null ? null : this.tokens.open(accessToken);
    const seen = holder?.kind === "transfer" ? await this.reader.byId(holder.id) : null;
    if (seen === null) {
      throw new TransferOfferNotFoundError();
    }
    if (seen.state === "accepted") {
      return;
    }
    const at = this.clock.now();
    const terms = await this.terms.accept(termsVersionId, at);
    await this.unitOfWork.run(async () => {
      const ticket = await this.tickets.load(seen.ticketId);
      if (ticket === null) {
        throw new TransferOfferNotFoundError();
      }
      await this.lock(ticket);
      const transfer = await this.transfers.loadForUpdate(seen.id);
      if (transfer === null) {
        throw new TransferOfferNotFoundError();
      }
      if (transfer.snapshot().state === "accepted") {
        return;
      }
      const giver = ticket.snapshot();
      const open = await this.sessions.of(ticket.sessionId);
      const given = transfer.accept(
        ticket,
        { id: this.ids.next(), code: this.codes.next() },
        open?.session.startsAt ?? giver.print.startsAt,
        at,
        terms,
      );
      if (!(await this.tickets.saveCancellation(ticket))) {
        throw new TransferOfferClosedError(giver.holderName);
      }
      await this.transfers.save(transfer);
      await this.tickets.issue([given]);
      await this.tellBoth(ticket, given, seen.id);
    });
  }

  private async lock(ticket: Ticket): Promise<void> {
    if (ticket.purchaseId === null) {
      await this.events.share(ticket.snapshot().eventId);
    } else {
      await this.purchases.lock(ticket.purchaseId);
    }
  }

  private async tellBoth(before: Ticket, given: Ticket, transferId: string): Promise<void> {
    const received = await this.holders.of({ kind: "transfer", id: transferId });
    if (received !== null) {
      await this.mails.tickets(received, `fe.transfer:${transferId}`);
    }
    const giver = await this.holders.of(holderOfTicket(before.snapshot()));
    if (giver !== null) {
      await this.mails.transferAccepted(giver, before.snapshot(), given.snapshot());
    }
  }
}
