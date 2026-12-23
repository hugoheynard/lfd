import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { TicketTransferRepository } from "../domain/ports/ticket-transfer.repository.js";

/** Trente jours après la séance : le temps d'un litige, pas plus. */
const KEPT_MS = 30 * 24 * 60 * 60_000;

export class ForgetTransferRecipientsCommand {}

/**
 * **Oublier qui n'a jamais accepté** (`plan-e6.md`, § 7) : le nom et l'adresse
 * d'une personne qui n'a rien demandé ne se gardent pas. Appelé par le balayage
 * horaire des rappels ; rejoué, il ne trouve plus rien.
 *
 * @sans-journal Un effacement d'office, sans auteur : le nombre est dans le rapport.
 */
@CommandHandler(ForgetTransferRecipientsCommand)
export class ForgetTransferRecipientsHandler implements ICommandHandler<
  ForgetTransferRecipientsCommand,
  number
> {
  constructor(
    private readonly transfers: TicketTransferRepository,
    private readonly clock: Clock,
  ) {}

  execute(): Promise<number> {
    const at = this.clock.now();
    return this.transfers.forgetRecipients(new Date(at.getTime() - KEPT_MS), at);
  }
}
