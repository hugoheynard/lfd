import {
  initialCollectionMeansPayloadSchema,
  type InitialCollectionMeansPayload,
  type InitialCollectionMeansView,
  type PayerMeansToConfirm,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { ChooseInitialCollectionMeansCommand } from "../application/commands/choose-initial-collection-means.command.js";
import { ListCompaniesMeansToConfirmQuery } from "../application/queries/list-companies-means-to-confirm.query.js";
import { GetInitialCollectionMeansQuery } from "../application/queries/get-initial-collection-means.query.js";

/**
 * Le **premier choix** du moyen d'encaissement d'un client, sous le droit
 * sociétés (décidé par Hugo le 2026-12-22) : celui qui accorde le paiement au
 * compte dit comment le client règle. Le changer ensuite reste comptable
 * (`AdminPayerCollectionMeansController`).
 */
@Controller("admin/companies")
@AdminSurface("b2b_companies")
export class AdminCompanyCollectionMeansController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les clients au compte dont personne n'a choisi le moyen, toutes entités en service. */
  @Get("collection-means/to-confirm")
  @AgentRead("Les clients dont le moyen de paiement au compte reste à confirmer, toutes entités")
  toConfirm(): Promise<readonly PayerMeansToConfirm[]> {
    return this.queries.execute<ListCompaniesMeansToConfirmQuery, readonly PayerMeansToConfirm[]>(
      new ListCompaniesMeansToConfirmQuery(),
    );
  }

  /** Le moyen déjà choisi, ceux qu'on peut choisir ici, et s'il reste à confirmer. */
  @Get(":companyId/collection-means/initial")
  @AgentRead("Le premier choix du moyen de paiement au compte d'un client, fait ou à faire")
  async read(@Param("companyId") companyId: string): Promise<InitialCollectionMeansView> {
    return this.queries.execute<GetInitialCollectionMeansQuery, InitialCollectionMeansView>(
      new GetInitialCollectionMeansQuery(companyId),
    );
  }

  /** Confirme le moyen d'un client déjà au compte — 409 si la comptabilité doit le changer. */
  @Put(":companyId/collection-means/initial")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent("le même moyen redemandé est déjà choisi : rien ne s'écrit (204)")
  async choose(
    @StaffUserId() staffUserId: string,
    @Param("companyId") companyId: string,
    @Body(new ZodBody(initialCollectionMeansPayloadSchema)) payload: InitialCollectionMeansPayload,
  ): Promise<void> {
    await this.commands.execute(
      new ChooseInitialCollectionMeansCommand(companyId, payload.means, staffUserId),
    );
  }
}
