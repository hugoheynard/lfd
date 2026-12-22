import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { GuestDesk } from "../../shared/application/guest-desk.js";
import { TicketRepository } from "../domain/ports/ticket.repository.js";
import { TicketAttendee } from "../domain/ticket-attendee.js";
import { TeamTicketNotFoundError } from "../domain/ticket-errors.js";

export class AttributeTicketCommand {
  constructor(
    readonly ticketId: string,
    /** Qui vient ; `null` retire l'attribution. */
    readonly attendee: { readonly name: string; readonly email: string | null } | null,
    readonly staffUserId: string,
  ) {}
}

const ATTRIBUTED = "folie_event_ticket.attributed";
const TICKET_SUBJECT = "folie_event_ticket";

/**
 * **L'équipe dit qui vient avec un billet** (`plan-de-table.md`, lot T0).
 * Aucun e-mail ne part, la place et l'argent ne bougent pas. Le fait dit
 * qu'un billet est attribué ou ne l'est plus, jamais à qui. Refait, le geste ne
 * fait rien.
 */
@CommandHandler(AttributeTicketCommand)
export class AttributeTicketHandler implements ICommandHandler<AttributeTicketCommand, void> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly tickets: TicketRepository,
  ) {}

  /**
   * @throws {TeamTicketNotFoundError} le billet n'existe pas, ou est hors du mur.
   * @throws {InvalidTicketError} un nom ou une adresse qui ne se lisent pas.
   * @throws {TicketNotAttributableError} le billet est annulé ou entré.
   */
  async execute({ ticketId, attendee, staffUserId }: AttributeTicketCommand): Promise<void> {
    const person = attendee === null ? null : TicketAttendee.of(attendee);
    const scope = await this.desk.scopeOf(staffUserId);
    await this.desk.write(async () => {
      const ticket = await this.tickets.loadWithin(ticketId, scope.legalEntityIds);
      if (ticket === null) {
        throw new TeamTicketNotFoundError();
      }
      if (!ticket.attributeTo(person)) {
        return null;
      }
      if (!(await this.tickets.saveAttendee(ticket))) {
        // Annulé ou entré pendant le geste : le billet relu dit lequel.
        (await this.tickets.loadWithin(ticketId, scope.legalEntityIds))?.attributeTo(person);
        return null;
      }
      const { id, code, legalEntityId, eventId, print } = ticket.snapshot();
      return {
        type: ATTRIBUTED,
        subjectType: TICKET_SUBJECT,
        subjectId: id,
        subjectLabel: print.eventTitle.fr,
        legalEntityId,
        details: { eventId, code, attributed: person !== null },
      };
    });
  }
}
