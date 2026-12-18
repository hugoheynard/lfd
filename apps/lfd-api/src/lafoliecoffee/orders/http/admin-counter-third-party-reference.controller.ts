import {
  type CounterThirdPartyReferencePayload,
  counterThirdPartyReferencePayloadSchema,
} from "@lfd/backoffice-contracts";
import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { RecordThirdPartyReferenceCommand } from "../application/commands/record-third-party-reference.command.js";

/**
 * **La référence de l'application tierce**, notée après la passation sur une
 * commande de particulier réglée par une application
 * (`commande-particulier-reglee-en-boutique.md`, § 8.2).
 *
 * Surface du comptoir, sous le droit de la saisie (`b2b_place_order:write`),
 * comme la commande qu'elle complète. Rend `204` — la fiche se relit ; un
 * refus est un `409` (déjà notée, pas une application) ou un `400`
 * (référence vide ou trop longue) qui porte sa phrase.
 */
@Controller("admin/counter/particular-orders")
@AdminSurface("b2b_counter")
export class AdminCounterThirdPartyReferenceController {
  constructor(private readonly commands: CommandBus) {}

  /** Une fois par commande : une référence posée ne se réécrit pas. */
  @Post(":id/third-party-reference")
  @RequirePermission("b2b_place_order:write")
  @HttpCode(HttpStatus.NO_CONTENT)
  async record(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(counterThirdPartyReferencePayloadSchema))
    payload: CounterThirdPartyReferencePayload,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RecordThirdPartyReferenceCommand, void>(
      new RecordThirdPartyReferenceCommand(id, staffUserId, payload.orderReference, intentKey),
    );
  }
}
