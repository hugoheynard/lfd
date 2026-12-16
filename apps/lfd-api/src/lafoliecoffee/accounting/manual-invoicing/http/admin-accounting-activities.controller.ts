import {
  type ManualInvoicingCreatedView,
  addActivityAccountPayloadSchema,
  createAccountingActivityPayloadSchema,
  type AccountingActivitiesView,
  type AddActivityAccountPayload,
  type CreateAccountingActivityPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { AddActivityAccountCommand } from "../application/commands/add-activity-account.command.js";
import { CreateAccountingActivityCommand } from "../application/commands/create-accounting-activity.command.js";
import { ListAccountingActivitiesQuery } from "../application/queries/list-accounting-activities.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface **staff** des activités et de leurs comptes de produit, dans
 * l'espace Finance (`plan-facture-libre.md`, § 2.8).
 */
@Controller("admin/accounting/activities")
@AdminSurface("company_finance")
export class AdminAccountingActivitiesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les activités et toutes leurs versions de comptes, par taux. */
  @Get()
  @AgentRead("Les activités comptables et leurs comptes de produit par taux de TVA")
  list(): Promise<AccountingActivitiesView> {
    return this.queries.execute<ListAccountingActivitiesQuery, AccountingActivitiesView>(
      new ListAccountingActivitiesQuery(),
    );
  }

  /** Ouvre une activité, sans compte, et rend son identifiant. `409` : nom déjà pris. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body(new ZodBody(createAccountingActivityPayloadSchema))
    payload: CreateAccountingActivityPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<ManualInvoicingCreatedView> {
    const id = await this.commands.execute<CreateAccountingActivityCommand, string>(
      new CreateAccountingActivityCommand(payload.name, staffUserId, intentKey),
    );
    return { id };
  }

  /**
   * Ajoute une version du compte d'un taux, à partir d'aujourd'hui au plus
   * tôt. `400` : antidatée ou mal formée ; `409` : ce taux a déjà une version
   * ce jour-là.
   */
  @Post(":activityId/accounts")
  @HttpCode(HttpStatus.NO_CONTENT)
  async addAccount(
    @Param("activityId") activityId: string,
    @Body(new ZodBody(addActivityAccountPayloadSchema)) payload: AddActivityAccountPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<AddActivityAccountCommand, void>(
      new AddActivityAccountCommand(activityId, payload, staffUserId, intentKey),
    );
  }
}
