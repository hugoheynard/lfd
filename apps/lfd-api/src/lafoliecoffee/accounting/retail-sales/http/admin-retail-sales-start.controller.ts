import {
  setRetailSalesStartPayloadSchema,
  type SetRetailSalesStartPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { SetRetailSalesStartCommand } from "../application/commands/set-retail-sales-start.command.js";

/**
 * Surface **staff** de la date de départ des ventes aux particuliers, dans
 * l'espace Finance : elle décide de ce qui partira au cabinet.
 */
@Controller("admin/accounting/legal-entities")
@AdminSurface("company_finance")
export class AdminRetailSalesStartController {
  constructor(private readonly commands: CommandBus) {}

  /**
   * Pose, change ou retire (`null`) la date. `409` : jour passé, vente déjà
   * enregistrée, ou société sans premier fichier d'export ; `404` : société
   * inconnue.
   */
  @Put(":legalEntityId/retail-sales-start")
  @HttpCode(HttpStatus.NO_CONTENT)
  async set(
    @Param("legalEntityId") legalEntityId: string,
    @Body(new ZodBody(setRetailSalesStartPayloadSchema)) payload: SetRetailSalesStartPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<SetRetailSalesStartCommand, void>(
      new SetRetailSalesStartCommand(legalEntityId, payload.startsOn, staffUserId, intentKey),
    );
  }
}
