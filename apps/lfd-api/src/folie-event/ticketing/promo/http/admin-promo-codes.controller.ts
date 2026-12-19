import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ArchivePromoCodeCommand } from "../application/archive-promo-code.js";
import { DeclarePromoCodeCommand } from "../application/declare-promo-code.js";
import { ListPromoCodesQuery } from "../application/list-promo-codes.js";
import type {
  FolieEventPromoCodeCreatedView,
  FolieEventPromoCodeView,
} from "../application/promo-code.views.js";
import { RevisePromoCodeCommand } from "../application/revise-promo-code.js";
import {
  declarePromoCodeSchema,
  promoTermsSchema,
  termsOf,
  type DeclarePromoCodeBody,
  type PromoTermsBody,
} from "./promo-code-payloads.js";

/**
 * **Les codes promo d'un événement** (`plan-e4.md`, § 5.6 et § 9), sous
 * `/folie-event/admin/events/:id/promo-codes` : le droit du programme, qui
 * règle les prix, et le mur entre sociétés — un événement ou un code d'une
 * autre société répond 404. Un code ne s'efface pas : il s'archive.
 */
@Controller("admin/events")
@AdminSurface("folie_event_programme")
export class AdminPromoCodesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(":id/promo-codes")
  @AgentRead(
    "Les codes promo d'un événement de Folie Event : remise, tarifs visés, utilisations, dépassement, fenêtre et archivage",
  )
  list(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly FolieEventPromoCodeView[]> {
    return this.queries.execute<ListPromoCodesQuery, readonly FolieEventPromoCodeView[]>(
      new ListPromoCodesQuery(id, staffUserId),
    );
  }

  @Post(":id/promo-codes")
  @Idempotent(
    "par unicité : les lettres d'un code en service sont uniques par événement (promo_code_unique_per_event) ; rejouée, la création est refusée (409) avant tout fait",
  )
  declare(
    @Param("id") id: string,
    @Body(new ZodBody(declarePromoCodeSchema)) body: DeclarePromoCodeBody,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventPromoCodeCreatedView> {
    const { code, ...terms } = body;
    return this.commands.execute<DeclarePromoCodeCommand, FolieEventPromoCodeCreatedView>(
      new DeclarePromoCodeCommand(id, code, termsOf(terms), staffUserId),
    );
  }

  @Put(":id/promo-codes/:promoCodeId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent("pose des valeurs : rejouée, les mêmes réglages ne s'écrivent ni ne se journalisent")
  async revise(
    @Param("id") id: string,
    @Param("promoCodeId") promoCodeId: string,
    @Body(new ZodBody(promoTermsSchema)) body: PromoTermsBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RevisePromoCodeCommand, void>(
      new RevisePromoCodeCommand(id, promoCodeId, termsOf(body), staffUserId),
    );
  }

  @Post(":id/promo-codes/:promoCodeId/archive")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent("par nature : un code archivé le reste, et le fait ne s'inscrit qu'au passage")
  async archive(
    @Param("id") id: string,
    @Param("promoCodeId") promoCodeId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ArchivePromoCodeCommand, void>(
      new ArchivePromoCodeCommand(id, promoCodeId, staffUserId),
    );
  }
}
