import type {
  FolieEventTicketingKeyPurpose,
  FolieEventTicketingKeysView,
} from "@lfd/backoffice-contracts";
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ListTicketingKeysQuery } from "../application/list-ticketing-keys.js";
import { RotateTicketingKeyCommand } from "../application/rotate-ticketing-key.js";
import { WithdrawTicketingKeyCommand } from "../application/withdraw-ticketing-key.js";
import { TicketingKeysNotAppliedInterceptor } from "./keys-not-applied.interceptor.js";
import { keyPurposeSchema } from "./ticketing-key-payloads.js";

/**
 * **Les clés des billets** (`plan-cles-des-billets.md`, § 5), sous
 * `/folie-event/admin/ticketing-keys`. Sans mur par société : une clé les sert
 * toutes, d'où un droit à part. Aucune réponse ne porte un secret, un scellé ni
 * une clé publique.
 */
@Controller("admin/ticketing-keys")
@AdminSurface("folie_event_keys")
@UseInterceptors(TicketingKeysNotAppliedInterceptor)
export class AdminTicketingKeysController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les clés qui signent les billets et les liens de Folie Events : dates, auteurs, état")
  list(): Promise<FolieEventTicketingKeysView> {
    return this.queries.execute<ListTicketingKeysQuery, FolieEventTicketingKeysView>(
      new ListTicketingKeysQuery(),
    );
  }

  /** Une clé neuve ; ce que l'ancienne a signé marche toujours. */
  @Post(":purpose/rotate")
  @HttpCode(HttpStatus.NO_CONTENT)
  async rotate(
    @Param("purpose", new ZodBody(keyPurposeSchema)) purpose: FolieEventTicketingKeyPurpose,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RotateTicketingKeyCommand, void>(
      new RotateTicketingKeyCommand(purpose, staffUserId, intentKey),
    );
  }

  /** Ce qu'elle a signé ne marche plus. */
  @Post(":id/withdraw")
  @HttpCode(HttpStatus.NO_CONTENT)
  async withdraw(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<WithdrawTicketingKeyCommand, void>(
      new WithdrawTicketingKeyCommand(id, staffUserId, intentKey),
    );
  }
}
