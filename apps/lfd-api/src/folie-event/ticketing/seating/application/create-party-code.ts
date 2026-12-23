import type { FolieEventPartyCodeView } from "@lfd/folie-event-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SeatingInvitations } from "../../../../seating/channels/guests/index.js";
import { BuyerVisits } from "./buyer-visits.js";

export class CreatePartyCodeCommand {
  constructor(readonly accessToken: string | null) {}
}

/** « Inviter des amis » : le code de la réservation, toujours le même. Le plan de table le garde et trace. */
@CommandHandler(CreatePartyCodeCommand)
export class CreatePartyCodeHandler implements ICommandHandler<
  CreatePartyCodeCommand,
  FolieEventPartyCodeView
> {
  constructor(
    private readonly buyers: BuyerVisits,
    private readonly invitations: SeatingInvitations,
  ) {}

  async execute({ accessToken }: CreatePartyCodeCommand): Promise<FolieEventPartyCodeView> {
    const { visit, bookingRef } = await this.buyers.of(accessToken);
    return { code: await this.invitations.codeFor(visit, bookingRef) };
  }
}
