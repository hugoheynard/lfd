import {
  giftOfferPayloadSchema,
  type GiftOfferCreated,
  type GiftOfferPayload,
  type GiftOfferView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { ArchiveGiftOfferCommand } from "../application/commands/archive-gift-offer.command.js";
import { CreateGiftOfferCommand } from "../application/commands/create-gift-offer.command.js";
import { EditGiftOfferCommand } from "../application/commands/edit-gift-offer.command.js";
import { PauseGiftOfferCommand } from "../application/commands/pause-gift-offer.command.js";
import { ResumeGiftOfferCommand } from "../application/commands/resume-gift-offer.command.js";
import { GetGiftOfferQuery } from "../application/queries/get-gift-offer.query.js";
import { ListGiftOffersQuery } from "../application/queries/list-gift-offers.query.js";
import { termsOf } from "./gift-offer-payloads.js";

/**
 * **Les offres cadeau** — `/admin/gift-offers`
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C10).
 *
 * Sous `lfc_order_gifts` : un droit à lui, parce qu'une offre engage de la
 * marchandise, pas un prix. Pas de `DELETE` : on archive.
 */
@Controller("admin/gift-offers")
@AdminSurface("lfc_order_gifts")
export class AdminGiftOffersController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead(
    "Les offres cadeau, archivées comprises : commandes servies, payées et restantes, pièces offertes",
  )
  list(): Promise<readonly GiftOfferView[]> {
    return this.queries.execute<ListGiftOffersQuery, readonly GiftOfferView[]>(
      new ListGiftOffersQuery(),
    );
  }

  @Get(":id")
  @AgentRead("Une offre cadeau : ses termes et les commandes qui l'ont")
  get(@Param("id") id: string): Promise<GiftOfferView> {
    return this.queries.execute<GetGiftOfferQuery, GiftOfferView>(new GetGiftOfferQuery(id));
  }

  /** Une clé d'intention par geste : un double clic n'en crée qu'une. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body(new ZodBody(giftOfferPayloadSchema)) payload: GiftOfferPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<GiftOfferCreated> {
    const id = await this.commands.execute<CreateGiftOfferCommand, string>(
      new CreateGiftOfferCommand(termsOf(payload), staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose des valeurs : rejouée, les mêmes termes ne changent rien et le handler rend avant toute écriture ni tout fait",
  )
  async edit(
    @Param("id") id: string,
    @Body(new ZodBody(giftOfferPayloadSchema)) payload: GiftOfferPayload,
  ): Promise<void> {
    await this.commands.execute<EditGiftOfferCommand, void>(
      new EditGiftOfferCommand(id, termsOf(payload)),
    );
  }

  @Put(":id/pause")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée sur une offre suspendue, l'agrégat refuse (409 GiftOfferAlreadyPausedError) avant toute écriture ni tout fait",
  )
  async pause(@Param("id") id: string): Promise<void> {
    await this.commands.execute<PauseGiftOfferCommand, void>(new PauseGiftOfferCommand(id));
  }

  @Put(":id/resume")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée sur une offre qui n'est pas suspendue, l'agrégat refuse (409 GiftOfferNotPausedError) avant toute écriture ni tout fait",
  )
  async resume(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ResumeGiftOfferCommand, void>(new ResumeGiftOfferCommand(id));
  }

  @Put(":id/archive")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée sur une offre archivée, l'agrégat refuse (409 GiftOfferArchivedError) avant toute écriture ni tout fait",
  )
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveGiftOfferCommand, void>(new ArchiveGiftOfferCommand(id));
  }
}
