import type { FolieEventGuestLinkView } from "@lfd/folie-event-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { GuestLinkTokens } from "../../keys/domain/guest-link-tokens.js";
import { guestLinkFact } from "../../tickets/application/attendee-changes.js";
import { BuyerTickets } from "./buyer-tickets.js";

export class RenewGuestLinkCommand {
  constructor(
    readonly accessToken: string | null,
    readonly ticketId: string,
  ) {}
}

/**
 * Le lien à envoyer à un convive. En refaire un tue le précédent, et n'apprend rien
 * à l'acheteur : la page du convive ne montre jamais une réponse, seulement sa date.
 */
@CommandHandler(RenewGuestLinkCommand)
export class RenewGuestLinkHandler implements ICommandHandler<
  RenewGuestLinkCommand,
  FolieEventGuestLinkView
> {
  constructor(
    private readonly tickets: BuyerTickets,
    private readonly tokens: GuestLinkTokens,
  ) {}

  async execute({
    accessToken,
    ticketId,
  }: RenewGuestLinkCommand): Promise<FolieEventGuestLinkView> {
    let rev = 0;
    await this.tickets.change(
      accessToken,
      ticketId,
      (ticket) => {
        rev = ticket.renewGuestLink();
        return true;
      },
      guestLinkFact,
    );
    return { token: this.tokens.issue({ ticketId, rev }) };
  }
}
