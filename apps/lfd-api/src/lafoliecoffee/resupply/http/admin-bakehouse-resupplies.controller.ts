import {
  type CreateBakehouseResupplyDraftPayload,
  createBakehouseResupplyDraftSchema,
  type BakehouseResupplyDraftView,
  type DiscardBakehouseResupplyDraftPayload,
  discardBakehouseResupplyDraftSchema,
  type SaveBakehouseResupplyDraftPayload,
  type SavedBakehouseResupplyDraftResponse,
  type UpdateBakehouseResupplyDraftPayload,
  updateBakehouseResupplyDraftSchema,
  type PlacedSiteResupplyResponse,
  type PlaceSiteResupplyPayload,
  placeSiteResupplySchema,
  type ResupplyArticleView,
  type ResupplyUsedNamesView,
} from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { PassesWhenResupplyOff, ResupplyEnabledGuard } from "./resupply-enabled.guard.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { CreateBakehouseResupplyDraftCommand } from "../application/create-bakehouse-resupply-draft.command.js";
import { DiscardBakehouseResupplyDraftCommand } from "../application/discard-bakehouse-resupply-draft.command.js";
import { ListBakehouseResupplyDraftsQuery } from "../application/list-bakehouse-resupply-drafts.query.js";
import { SaveBakehouseResupplyDraftCommand } from "../application/save-bakehouse-resupply-draft.command.js";
import { SendBakehouseResupplyDraftCommand } from "../application/send-bakehouse-resupply-draft.command.js";
import { ListResupplyUsedNamesQuery } from "../application/list-resupply-used-names.query.js";
import { ListResupplyArticlesQuery } from "../application/list-resupply-articles.query.js";
import { MarkResupplyMountedCommand } from "../application/mark-resupply-mounted.command.js";
import { draftLineOf } from "../domain/bakehouse-resupply-draft-content.js";
import { SendBakehouseResupplyCommand } from "../application/send-bakehouse-resupply.command.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Envoyer un réassort depuis le fournil** — « je t'envoie ça » (R1d,
 * `reassort-boutiques/README.md`, Hugo 2026-10-21).
 *
 * Sous SON droit, `production_resupply` — distinct de `handover_counter` :
 * envoyer depuis le fournil n'est pas tenir le comptoir. Le point est dans
 * l'URL ; le réassort créé l'est sous ce point, à part de la demande en cours
 * du comptoir. Les points proposés se lisent sur `GET
 * /admin/pickup-addresses`, ouvert à ce droit.
 */
@Controller("admin/bakehouse-resupplies")
@AdminSurface("production_resupply")
@UseGuards(ResupplyEnabledGuard)
export class AdminBakehouseResuppliesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les articles proposables : le catalogue publié de la boutique, sans prix. */
  @Get("articles")
  @AgentRead("Les articles que le fournil peut envoyer en réassort, sans prix")
  articles(): Promise<readonly ResupplyArticleView[]> {
    return this.queries.execute<ListResupplyArticlesQuery, readonly ResupplyArticleView[]>(
      new ListResupplyArticlesQuery(),
    );
  }

  /** Les noms déjà employés au point, proposés à la saisie (R1g). */
  @Get("sites/:siteId/names")
  @AgentRead("Les noms de réassort déjà employés pour un point de vente")
  names(@Param("siteId") siteId: string): Promise<ResupplyUsedNamesView> {
    return this.queries.execute<ListResupplyUsedNamesQuery, ResupplyUsedNamesView>(
      new ListResupplyUsedNamesQuery(siteId),
    );
  }

  @Post("sites/:siteId")
  @Idempotent(
    "par sa propre clé : la clé d'envoi de l'écran (sendOnceUnderKey) ; rejouée, le réassort écrit sous cette clé est retrouvé, relu sous transaction, et rien n'est réécrit",
  )
  async send(
    @Param("siteId") siteId: string,
    @Body(new ZodBody(placeSiteResupplySchema)) body: PlaceSiteResupplyPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<PlacedSiteResupplyResponse> {
    const id = await this.commands.execute<SendBakehouseResupplyCommand, string>(
      new SendBakehouseResupplyCommand(
        siteId,
        body.key,
        body.target,
        body.lines,
        staffUserId,
        body.name ?? null,
        body.arrivalBy ?? null,
      ),
    );
    return { id };
  }

  /**
   * « Monté » (R3e) : le réassort d'un point servi sur place est là — la
   * cloche sonne au comptoir. Sous `production_resupply:write`, le droit de
   * l'envoi du fournil. Idempotent : un second « Monté » répond 204 sans rien
   * changer.
   */
  @Post("sites/:siteId/:resupplyId/mounted")
  @PassesWhenResupplyOff(
    "dire monté un réassort déjà envoyé : éteindre n'arrête pas ce qui est en route",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée sur un réassort déjà arrivé, l'agrégat rend faux et ni l'écriture ni la cloche ne partent",
  )
  async mounted(
    @Param("siteId") siteId: string,
    @Param("resupplyId") resupplyId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<MarkResupplyMountedCommand, void>(
      new MarkResupplyMountedCommand(siteId, resupplyId, staffUserId),
    );
  }

  /** Les brouillons ouverts du fournil, le dernier enregistré d'abord. */
  @Get("drafts")
  @AgentRead("Les réassorts commencés par le fournil et pas encore envoyés")
  drafts(): Promise<readonly BakehouseResupplyDraftView[]> {
    return this.queries.execute<
      ListBakehouseResupplyDraftsQuery,
      readonly BakehouseResupplyDraftView[]
    >(new ListBakehouseResupplyDraftsQuery());
  }

  /** « Enregistrer comme brouillon », la première fois. */
  @Post("drafts")
  @Idempotent(
    "par sa propre clé : la clé du brouillon fournie par l'écran ; rejouée, le brouillon déjà écrit sous cette clé est rendu tel quel sans rien réécrire",
  )
  createDraft(
    @Body(new ZodBody(createBakehouseResupplyDraftSchema))
    body: CreateBakehouseResupplyDraftPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<SavedBakehouseResupplyDraftResponse> {
    return this.commands.execute<
      CreateBakehouseResupplyDraftCommand,
      SavedBakehouseResupplyDraftResponse
    >(new CreateBakehouseResupplyDraftCommand(contentOf(body), staffUserId, body.key));
  }

  /** Réécrire un brouillon repris, sous la version lue (409 si périmée). */
  @Put("drafts/:draftId")
  @Idempotent(
    "par sa propre clé : la version lue du brouillon ; rejouée, l'enregistrement l'a fait monter et la requête est refusée (409 BakehouseResupplyDraftChangedMeanwhileError) avant toute écriture",
  )
  saveDraft(
    @Param("draftId") draftId: string,
    @Body(new ZodBody(updateBakehouseResupplyDraftSchema))
    body: UpdateBakehouseResupplyDraftPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<SavedBakehouseResupplyDraftResponse> {
    return this.commands.execute<
      SaveBakehouseResupplyDraftCommand,
      SavedBakehouseResupplyDraftResponse
    >(new SaveBakehouseResupplyDraftCommand(draftId, contentOf(body), body.version, staffUserId));
  }

  /** « Supprimer le brouillon » : il passe `discarded`, la ligne reste. */
  @Post("drafts/:draftId/discard")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition sous la version lue : rejouée, le brouillon est écarté et l'agrégat refuse (409 BakehouseResupplyDraftClosedError) avant toute écriture",
  )
  async discardDraft(
    @Param("draftId") draftId: string,
    @Body(new ZodBody(discardBakehouseResupplyDraftSchema))
    body: DiscardBakehouseResupplyDraftPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<DiscardBakehouseResupplyDraftCommand, void>(
      new DiscardBakehouseResupplyDraftCommand(draftId, body.version, staffUserId),
    );
  }

  /** Envoyer un brouillon : le contenu de l'écran part, le brouillon passe `sent`. */
  @Post("drafts/:draftId/send")
  @Idempotent(
    "porte la version lue : rejouée, le brouillon déjà envoyé rend le réassort qu'il a produit (sentAfter) sans en écrire un second",
  )
  async sendDraft(
    @Param("draftId") draftId: string,
    @Body(new ZodBody(updateBakehouseResupplyDraftSchema))
    body: UpdateBakehouseResupplyDraftPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<PlacedSiteResupplyResponse> {
    const id = await this.commands.execute<SendBakehouseResupplyDraftCommand, string>(
      new SendBakehouseResupplyDraftCommand(draftId, contentOf(body), body.version, staffUserId),
    );
    return { id };
  }
}

/** Le contenu du brouillon tel que l'écran l'envoie. */
function contentOf(body: SaveBakehouseResupplyDraftPayload) {
  return {
    siteId: body.siteId,
    target: body.target,
    name: body.name,
    arrivalBy: body.arrivalBy ?? null,
    lines: body.lines.map(draftLineOf),
  };
}
