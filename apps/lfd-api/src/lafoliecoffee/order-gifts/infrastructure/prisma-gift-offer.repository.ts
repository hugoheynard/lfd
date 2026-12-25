import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { GiftOffer } from "../domain/entities/gift-offer.js";
import { GiftOfferRepository } from "../domain/ports/gift-offer.repository.js";

/** Le dépôt d'écriture des offres cadeau, sur `order_gift_offers`. */
@Injectable()
export class PrismaGiftOfferRepository extends GiftOfferRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(offer: GiftOffer): Promise<void> {
    await this.prisma.orderGiftOffer.create({ data: offer.snapshot() });
  }

  /**
   * Le verrou, PUIS la lecture : deux instructions, parce que la seconde doit
   * voir ce que la transaction attendue vient de valider.
   */
  async lock(id: string): Promise<GiftOffer | null> {
    await this.prisma.$queryRaw`
      SELECT "id" FROM "public"."order_gift_offers" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.orderGiftOffer.findUnique({ where: { id } });
    return row === null ? null : GiftOffer.reconstitute(row);
  }

  async save(offer: GiftOffer): Promise<void> {
    const { id, ...columns } = offer.snapshot();
    await this.prisma.orderGiftOffer.update({ where: { id }, data: columns });
  }
}
