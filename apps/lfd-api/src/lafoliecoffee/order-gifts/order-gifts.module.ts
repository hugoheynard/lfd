import { Module } from "@nestjs/common";

import { CatalogModule } from "../catalog/catalog.module.js";
import { ArchiveGiftOfferHandler } from "./application/commands/archive-gift-offer.handler.js";
import { CreateGiftOfferHandler } from "./application/commands/create-gift-offer.handler.js";
import { EditGiftOfferHandler } from "./application/commands/edit-gift-offer.handler.js";
import { PauseGiftOfferHandler } from "./application/commands/pause-gift-offer.handler.js";
import { ResumeGiftOfferHandler } from "./application/commands/resume-gift-offer.handler.js";
import { GetGiftOfferHandler } from "./application/queries/get-gift-offer.handler.js";
import { ListGiftOffersHandler } from "./application/queries/list-gift-offers.handler.js";
import { ListShopGiftsHandler } from "./application/queries/list-shop-gifts.handler.js";
import { GiftOfferTermsCheck } from "./application/services/gift-offer-terms-check.js";
import { OrderGiftFollowing } from "./application/services/order-gift-following.js";
import { OrderGiftHolding } from "./application/services/order-gift-holding.js";
import { GiftArticlesReader, GiftOperationsReader } from "./domain/ports/gift-articles.reader.js";
import { GiftEngagementsReader } from "./domain/ports/gift-engagements.reader.js";
import { GiftOfferRepository } from "./domain/ports/gift-offer.repository.js";
import { GiftOffersReader, OpenGiftOffersReader } from "./domain/ports/gift-offers.reader.js";
import { AdminGiftOffersController } from "./http/admin-gift-offers.controller.js";
import { MyShopGiftsController } from "./http/my-shop-gifts.controller.js";
import { ShopGiftsController } from "./http/shop-gifts.controller.js";
import {
  CatalogBackedGiftArticlesReader,
  CatalogBackedGiftOperationsReader,
} from "./infrastructure/catalog-backed-gift-articles.reader.js";
import { PrismaGiftOfferRepository } from "./infrastructure/prisma-gift-offer.repository.js";
import {
  PrismaGiftOffersReader,
  PrismaOpenGiftOffersReader,
} from "./infrastructure/prisma-gift-offers.reader.js";
import { PrismaGiftEngagementsReader } from "./infrastructure/prisma-gift-engagements.reader.js";

/**
 * **Les cadeaux de commande** — les offres et leur compte
 * (`documentation/promotions/plan-cadeaux-de-commande.md`).
 *
 * Un contexte à part des promotions (C1) : une promotion change un prix, un
 * cadeau n'en change aucun — il ne traverse ni le calcul, ni la facture.
 *
 * Le cadeau d'une commande est une de ses lignes : il lui appartient.
 *
 * Exporte ce que la commande lui demande (proposer, engager, suivre), que
 * `appBootstrap/wiring/lafoliecoffee/order-gifts.module.ts` relie à ses ports.
 */
@Module({
  imports: [CatalogModule],
  controllers: [AdminGiftOffersController, MyShopGiftsController, ShopGiftsController],
  providers: [
    { provide: GiftOfferRepository, useClass: PrismaGiftOfferRepository },
    { provide: OpenGiftOffersReader, useClass: PrismaOpenGiftOffersReader },
    { provide: GiftOffersReader, useClass: PrismaGiftOffersReader },
    { provide: GiftEngagementsReader, useClass: PrismaGiftEngagementsReader },
    { provide: GiftArticlesReader, useClass: CatalogBackedGiftArticlesReader },
    { provide: GiftOperationsReader, useClass: CatalogBackedGiftOperationsReader },
    CreateGiftOfferHandler,
    EditGiftOfferHandler,
    PauseGiftOfferHandler,
    ResumeGiftOfferHandler,
    ArchiveGiftOfferHandler,
    ListGiftOffersHandler,
    GetGiftOfferHandler,
    ListShopGiftsHandler,
    GiftOfferTermsCheck,
    OrderGiftHolding,
    OrderGiftFollowing,
  ],
  exports: [OrderGiftHolding, OrderGiftFollowing],
})
export class OrderGiftsModule {}
