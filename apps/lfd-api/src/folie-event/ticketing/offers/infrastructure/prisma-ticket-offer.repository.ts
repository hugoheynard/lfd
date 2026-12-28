import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TicketOfferRepository } from "../domain/ports/ticket-offer.repository.js";
import type { TicketOffer } from "../domain/ticket-offer.js";

@Injectable()
export class PrismaTicketOfferRepository extends TicketOfferRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(offers: readonly TicketOffer[]): Promise<void> {
    if (offers.length === 0) {
      return;
    }
    await this.prisma.folieEventTicketOffer.createMany({
      data: offers.map((offer) => offer.snapshot()),
    });
  }
}
