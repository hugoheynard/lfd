import type { SeatingAllergyOptionsView } from "@lfd/backoffice-contracts";
import { Body, Controller, Delete, Get, HttpCode, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { EraseGuestAllergiesCommand } from "../application/erase-guest-allergies.js";
import { GetSeatingAllergyOptionsQuery } from "../application/get-allergy-options.js";
import { RecordGuestAllergiesCommand } from "../application/record-guest-allergies.js";
import { recordAllergiesSchema, type RecordAllergiesBody } from "./service-payloads.js";

/**
 * 🔴 Ce que l'équipe saisit de la santé d'un convive, sous son propre droit.
 * Aucune route ne rend UNE réponse : elles se lisent sur la fiche de service.
 */
@Controller("plans/:type/:id")
@AdminSurface("seating_allergies")
export class SeatingAllergiesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get("allergy-options")
  @AgentRead("Les allergènes à proposer à un convive d'une soirée, et le texte d'accord à lui lire")
  options(
    @Param("type") type: string,
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<SeatingAllergyOptionsView> {
    return this.queries.execute<GetSeatingAllergyOptionsQuery, SeatingAllergyOptionsView>(
      new GetSeatingAllergyOptionsQuery({ type, id }, staffUserId),
    );
  }

  @Put("guests/:guestRef/allergies")
  @HttpCode(204)
  @Idempotent("pose une réponse : rejouée, la même personne dit la même chose et rien ne s'écrit")
  async record(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("guestRef") guestRef: string,
    @Body(new ZodBody(recordAllergiesSchema)) body: RecordAllergiesBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RecordGuestAllergiesCommand, void>(
      new RecordGuestAllergiesCommand({ subject: { type, id }, staffUserId }, guestRef, body),
    );
  }

  @Delete("guests/:guestRef/allergies")
  @HttpCode(204)
  @Idempotent("efface une réponse : déjà effacée, rien ne s'écrit")
  async erase(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("guestRef") guestRef: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<EraseGuestAllergiesCommand, void>(
      new EraseGuestAllergiesCommand({ subject: { type, id }, staffUserId }, guestRef),
    );
  }
}
