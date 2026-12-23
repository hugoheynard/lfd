import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { ResaleListingReader } from "../domain/ports/resale-listing.reader.js";
import { ResaleListingNotFoundError } from "../domain/resale-errors.js";
import { ResaleRefunds } from "./resale-refunds.js";

export class RetryResaleRefundCommand {
  constructor(
    readonly listingId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **« Relancer »** le remboursement d'un vendeur (`plan-e6.md`, § 6.5), quand
 * l'abonné n'y est pas arrivé : le même geste, dont le refus se lit à l'écran.
 * Déjà remboursé, rien ne repart. Une annonce d'une société que la personne ne
 * gère pas répond comme une annonce inconnue.
 *
 * @sans-journal Le fait `folie_event_purchase.refunded` s'inscrit dans `ResaleRefunds`.
 */
@CommandHandler(RetryResaleRefundCommand)
export class RetryResaleRefundHandler implements ICommandHandler<RetryResaleRefundCommand, void> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly listings: ResaleListingReader,
    private readonly refunds: ResaleRefunds,
    private readonly clock: Clock,
  ) {}

  /** @throws {ResaleListingNotFoundError} inconnue, pas vendue, ou hors du mur. */
  async execute({ listingId, staffUserId }: RetryResaleRefundCommand): Promise<void> {
    const scope = await this.desk.scopeOf(staffUserId);
    const listing = await this.listings.byId(listingId);
    if (listing === null || !scope.legalEntityIds.includes(listing.legalEntityId)) {
      throw new ResaleListingNotFoundError();
    }
    await this.refunds.refund(listingId, this.clock.now());
  }
}
