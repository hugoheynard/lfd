import { Injectable } from "@nestjs/common";

import { GuestLinkTokens } from "../../keys/domain/guest-link-tokens.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { GuestLinkNotFoundError } from "../../tickets/domain/ticket-errors.js";
import type { Ticket } from "../../tickets/domain/ticket.js";

/** **Reconnaître un convive** par son lien : un seul billet, et le dernier lien fait. */
@Injectable()
export class GuestLinks {
  constructor(
    private readonly tokens: GuestLinkTokens,
    private readonly tickets: TicketRepository,
  ) {}

  /**
   * Le billet, même annulé : effacer ses allergies n'attend pas qu'il vive.
   *
   * @returns `null` : le jeton est faux, ou un lien plus récent l'a tué.
   */
  async ticketOf(token: string | null): Promise<Ticket | null> {
    const link = token === null ? null : this.tokens.open(token);
    const ticket = link === null ? null : await this.tickets.load(link.ticketId);
    return ticket?.snapshot().guestLinkRev === link?.rev ? ticket : null;
  }

  /** @throws {GuestLinkNotFoundError} faux, refait depuis, ou le billet est annulé. */
  async livingTicketOf(token: string | null): Promise<Ticket> {
    const ticket = await this.ticketOf(token);
    if (ticket === null || ticket.snapshot().state === "cancelled") {
      throw new GuestLinkNotFoundError();
    }
    return ticket;
  }
}
