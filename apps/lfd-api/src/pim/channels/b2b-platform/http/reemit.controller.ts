import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import type { CreatedIdResponse } from "@lfd/contracts";
import {
  reemitCatalogPayloadSchema,
  type CatalogReemissionView,
  type LatestCatalogReemissionView,
  type ReemitCatalogPayload,
} from "@lfd/pim-contracts";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { GetCatalogReemissionQuery } from "../application/get-catalog-reemission.js";
import { GetLatestCatalogReemissionQuery } from "../application/get-latest-catalog-reemission.js";
import { StartCatalogReemissionCommand } from "../application/start-catalog-reemission.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * La réémission du catalogue, **suivie comme un travail** (2026-10-18).
 *
 * - `POST /pim/channels/b2b/reemit` lance et rend `202` + l'identifiant :
 *   la réémission tourne en arrière-plan, la réponse n'attend plus ses ~73 s ;
 * - `GET /pim/channels/b2b/reemit/latest` — la dernière, ou `{ job: null }` ;
 * - `GET /pim/channels/b2b/reemit/:id` — un travail et son compte rendu.
 *
 * Lancer demande `pim_channels:write`, relire `pim_channels:read` (le verbe),
 * et la clé d'intention de l'écran (`Idempotency-Key`) : un double clic ne
 * lance qu'un travail.
 */
@AdminSurface("pim_channels")
@Controller("reemit")
export class B2bReemitController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async reemit(
    @Body(new ZodBody(reemitCatalogPayloadSchema)) body: ReemitCatalogPayload,
    @IntentKey() intentKey: string,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<StartCatalogReemissionCommand, string>(
      new StartCatalogReemissionCommand(body.productId ?? null, intentKey),
    );
    return { id };
  }

  // `latest` AVANT `:id`, sinon le paramètre l'avale.
  @Get("latest")
  @AgentRead("La dernière réémission du catalogue vers la plateforme de vente, et son avancement")
  latest(): Promise<LatestCatalogReemissionView> {
    return this.queries.execute<GetLatestCatalogReemissionQuery, LatestCatalogReemissionView>(
      new GetLatestCatalogReemissionQuery(),
    );
  }

  @Get(":id")
  @AgentRead("Une réémission du catalogue vers la plateforme de vente, par son identifiant")
  byId(@Param("id") id: string): Promise<CatalogReemissionView> {
    return this.queries.execute<GetCatalogReemissionQuery, CatalogReemissionView>(
      new GetCatalogReemissionQuery(id),
    );
  }
}
