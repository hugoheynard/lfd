import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { GuestDesk } from "../../shared/application/guest-desk.js";
import { TicketRepository } from "../domain/ports/ticket.repository.js";
import { TicketAttendee } from "../domain/ticket-attendee.js";
import { TeamTicketNotFoundError, TicketAttributionMovedError } from "../domain/ticket-errors.js";
import { attributedFact, changeAttendee } from "./attendee-changes.js";

export class AttributeTicketCommand {
  constructor(
    readonly ticketId: string,
    /** Qui vient ; `null` retire l'attribution. */
    readonly attendee: { readonly name: string; readonly email: string | null } | null,
    readonly staffUserId: string,
    /** `true` : on corrige son nom ; `false` : une autre personne, même du même nom. */
    readonly samePerson?: boolean,
  ) {}
}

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
   * @throws {TicketNotAttributedError} une correction, et personne à corriger.
   * @throws {TicketAttributionMovedError} une autre attribution est passée pendant le geste.
   */
  async execute({
    ticketId,
    attendee,
    staffUserId,
    samePerson,
  }: AttributeTicketCommand): Promise<void> {
    const person = attendee === null ? null : TicketAttendee.of(attendee);
    const scope = await this.desk.scopeOf(staffUserId);
    await this.desk.write(async () => {
      const ticket = await changeAttendee(this.tickets, {
        load: () => this.tickets.loadWithin(ticketId, scope.legalEntityIds),
        change: (found) => found.attributeTo(person, samePerson),
        missing: () => new TeamTicketNotFoundError(),
        moved: () => new TicketAttributionMovedError(),
      });
      return ticket === null ? null : attributedFact(ticket);
    });
  }
}
