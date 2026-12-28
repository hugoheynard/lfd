import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import type { TicketHolder } from "../../keys/domain/access-tokens.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { GuestDesk, type GuestFact } from "../../shared/application/guest-desk.js";
import { HolderTicketsReader, type HolderTickets } from "../domain/ports/holder-tickets.reader.js";
import { ticketTextIn } from "../domain/ticket-holder.js";
import { NothingToResendError, ResendTargetNotFoundError } from "../domain/ticket-errors.js";

/** Ce que l'équipe renvoie : une inscription ou une commande payée. */
export type ResendableHolder = TicketHolder & { readonly kind: "registration" | "purchase" };

export class ResendTicketsCommand {
  constructor(
    readonly holder: ResendableHolder,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

const RESENT = "folie_event_ticket.resent";
const EVENT_SUBJECT = "folie_event_event";

/**
 * **Renvoyer les billets** (`plan-e2.md`, § 8.2) : l'équipe redemande
 * l'e-mail `folie-event.tickets` d'une inscription ou d'une commande, à
 * l'adresse qu'elle porte, avec ses billets encore valides. Une fois par
 * intention : l'e-mail a la clé `fe.resend:<intention>`, et le fait
 * `folie_event_ticket.resent` s'inscrit dans la même transaction. Jamais
 * d'adresse au journal.
 */
@CommandHandler(ResendTicketsCommand)
export class ResendTicketsHandler implements ICommandHandler<ResendTicketsCommand, void> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
    private readonly intents: OncePerIntent,
  ) {}

  /**
   * @throws {ResendTargetNotFoundError} inconnue, ou d'une société hors du mur.
   * @throws {NothingToResendError} aucun billet valide.
   */
  execute(command: ResendTicketsCommand): Promise<void> {
    const { holder, staffUserId, intentKey } = command;
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-event.tickets.resend",
        subject: intentSubject("folie-event-resend", holder.kind, holder.id),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.resend(command, seal),
    );
  }

  private async resend(
    { holder, staffUserId, intentKey }: ResendTicketsCommand,
    seal: (result: void) => Promise<void>,
  ): Promise<void> {
    const scope = await this.desk.scopeOf(staffUserId);
    await this.desk.write(async () => {
      const found = await this.holders.of(holder);
      if (found === null || !scope.legalEntityIds.includes(found.legalEntityId)) {
        throw new ResendTargetNotFoundError();
      }
      if (!(await this.mails.tickets(found, `fe.resend:${intentKey}`))) {
        throw new NothingToResendError();
      }
      await seal();
      return factOf(found);
    });
  }
}

/** La soirée, le genre et le nombre de billets renvoyés ; jamais l'adresse. */
function factOf(found: HolderTickets): GuestFact {
  const valid = found.tickets.filter((ticket) => ticket.state === "valid");
  const title = found.tickets[0]?.print.eventTitle;
  return {
    type: RESENT,
    subjectType: EVENT_SUBJECT,
    subjectId: found.eventId,
    subjectLabel: title === undefined ? found.eventId : ticketTextIn(title, "fr"),
    legalEntityId: found.legalEntityId,
    details: { holderType: found.holder.kind, holderId: found.holder.id, count: valid.length },
  };
}
