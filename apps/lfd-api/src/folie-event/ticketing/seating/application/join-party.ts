import type { FolieEventPartyJoinedView } from "@lfd/folie-event-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SeatingInvitations } from "../../../../seating/channels/guests/index.js";
import { BuyerVisits } from "./buyer-visits.js";

export class JoinPartyCommand {
  constructor(
    readonly accessToken: string | null,
    readonly code: string,
  ) {}
}

/** Entrer le code d'un ami. Il faut déjà un billet de la même séance : le jeton le dit. */
@CommandHandler(JoinPartyCommand)
export class JoinPartyHandler implements ICommandHandler<
  JoinPartyCommand,
  FolieEventPartyJoinedView
> {
  constructor(
    private readonly buyers: BuyerVisits,
    private readonly invitations: SeatingInvitations,
  ) {}

  async execute({ accessToken, code }: JoinPartyCommand): Promise<FolieEventPartyJoinedView> {
    const { visit, bookingRef } = await this.buyers.of(accessToken);
    return this.invitations.join(visit, bookingRef, code);
  }
}
