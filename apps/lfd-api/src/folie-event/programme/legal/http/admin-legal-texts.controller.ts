import type { FolieEventLegalTextsView } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { LegalTarget } from "../application/legal-desk.js";
import { ListLegalTextsQuery } from "../application/list-legal-texts.js";
import { PublishLegalTextCommand } from "../application/publish-legal-text.js";
import { WriteLegalTextCommand } from "../application/write-legal-text.js";
import {
  publishLegalTextSchema,
  siteKindSchema,
  writeLegalTextSchema,
  type PublishLegalTextBody,
  type SiteKindParam,
  type WriteLegalTextBody,
} from "./legal-payloads.js";

/**
 * **Les textes légaux de Folie Events** (`documentation/legal/les-textes-legaux.md`) : les
 * CGV de mes sociétés, et ceux du site. Adresse : `/folie-event/admin/legal`.
 */
@Controller("admin/legal")
@AdminSurface("folie_event_legal")
export class AdminLegalTextsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les CGV et textes légaux de Folie Events, dans mes sociétés")
  list(@StaffUserId() staffUserId: string): Promise<FolieEventLegalTextsView> {
    return this.queries.execute<ListLegalTextsQuery, FolieEventLegalTextsView>(
      new ListLegalTextsQuery(staffUserId),
    );
  }

  @Put("sales-terms/:legalEntityId")
  @HttpCode(204)
  @Idempotent("pose le brouillon entier : identique, il ne s'écrit ni ne se journalise")
  writeSalesTerms(
    @Param("legalEntityId") legalEntityId: string,
    @Body(new ZodBody(writeLegalTextSchema)) body: WriteLegalTextBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    return this.write({ kind: "sales_terms", legalEntityId }, body, staffUserId);
  }

  @Post("sales-terms/:legalEntityId/publish")
  @HttpCode(204)
  @Idempotent(
    "porte la version vue : rejoué après avoir publié, il se refuse sans créer de seconde version",
  )
  publishSalesTerms(
    @Param("legalEntityId") legalEntityId: string,
    @Body(new ZodBody(publishLegalTextSchema)) body: PublishLegalTextBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    return this.publish({ kind: "sales_terms", legalEntityId }, body, staffUserId);
  }

  @Put("site/:kind")
  @HttpCode(204)
  @Idempotent("pose le brouillon entier : identique, il ne s'écrit ni ne se journalise")
  writeSiteText(
    @Param("kind", new ZodBody(siteKindSchema)) kind: SiteKindParam,
    @Body(new ZodBody(writeLegalTextSchema)) body: WriteLegalTextBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    return this.write({ kind, legalEntityId: null }, body, staffUserId);
  }

  @Post("site/:kind/publish")
  @HttpCode(204)
  @Idempotent(
    "porte la version vue : rejoué après avoir publié, il se refuse sans créer de seconde version",
  )
  publishSiteText(
    @Param("kind", new ZodBody(siteKindSchema)) kind: SiteKindParam,
    @Body(new ZodBody(publishLegalTextSchema)) body: PublishLegalTextBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    return this.publish({ kind, legalEntityId: null }, body, staffUserId);
  }

  private write(target: LegalTarget, body: WriteLegalTextBody, staffUserId: string): Promise<void> {
    const { version, ...content } = body;
    return this.commands.execute<WriteLegalTextCommand, void>(
      new WriteLegalTextCommand(target, content, version, staffUserId),
    );
  }

  private publish(
    target: LegalTarget,
    { version }: PublishLegalTextBody,
    staffUserId: string,
  ): Promise<void> {
    return this.commands.execute<PublishLegalTextCommand, void>(
      new PublishLegalTextCommand(target, version, staffUserId),
    );
  }
}
