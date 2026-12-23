import { Injectable } from "@nestjs/common";

import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { PurchaseRefunds } from "../../refunds/application/purchase-refunds.js";
import { refundFactOf } from "../../refunds/application/refund-facts.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { HolderTicketsReader } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { ResaleListingReader } from "../domain/ports/resale-listing.reader.js";
import { ResaleListingNotFoundError } from "../domain/resale-errors.js";

/**
 * **Rembourser le vendeur d'un billet revendu** (`plan-e6.md`, § 6.5) : la
 * décision, la demande à `payment`, l'avoir, le fait au journal et l'e-mail au
 * vendeur, ensemble ou pas du tout. Une fois par annonce
 * (`refund_decision_resale_listing_id_key`) : refait, le geste ne fait rien.
 *
 * Le même geste pour l'abonné du fait `folie_event_resale.sold` et pour
 * « Relancer » : ce que l'un n'a pas pu faire, l'autre le reprend.
 */
@Injectable()
export class ResaleRefunds {
  constructor(
    private readonly listings: ResaleListingReader,
    private readonly refunds: PurchaseRefunds,
    private readonly desk: GuestDesk,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
  ) {}

  /** @throws {ResaleListingNotFoundError} aucune annonce vendue sous cet identifiant. */
  async refund(listingId: string, at: Date): Promise<void> {
    const listing = await this.listings.byId(listingId);
    if (listing?.sale == null) {
      throw new ResaleListingNotFoundError();
    }
    const { ticketId, purchaseId, sale } = listing;
    await this.desk.write(async () => {
      const made = await this.refunds.refundResale(
        { listingId, ticketId, purchaseId, dueCents: sale.dueCents },
        at,
      );
      if (made === null) {
        return null;
      }
      await this.tellSeller(purchaseId, ticketId, sale.dueCents);
      return refundFactOf(made);
    });
  }

  private async tellSeller(purchaseId: string, ticketId: string, dueCents: number): Promise<void> {
    const seller = await this.holders.of({ kind: "purchase", id: purchaseId });
    const ticket = seller?.tickets.find(({ id }) => id === ticketId);
    if (seller !== null && ticket !== undefined) {
      await this.mails.ticketResold(seller, ticket, dueCents);
    }
  }
}
