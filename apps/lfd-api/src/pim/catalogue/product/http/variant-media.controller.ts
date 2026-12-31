import { Body, Controller, Param, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import { setVariantMediaPayloadSchema, type SetVariantMediaPayload } from "@lfd/pim-contracts";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { SetVariantMediaCommand } from "../variants/set-variant-media.js";

/** **Les photos propres d'une déclinaison**, sous le même mur que les fiches. */
@AdminSurface("pim_catalog")
@Controller("catalogue/products")
export class VariantMediaController {
  constructor(private readonly commands: CommandBus) {}

  /** L'ouverture et la vignette de la déclinaison ; `null` = celle de la fiche. */
  @Put(":id/variants/:variantId/media")
  @Idempotent(
    "pose des valeurs : rejouée, la même requête laisse la déclinaison telle quelle, et le journal se tait quand rien n'a changé",
  )
  async setVariantMedia(
    @Param("id") id: string,
    @Param("variantId") variantId: string,
    @Body(new ZodBody(setVariantMediaPayloadSchema)) body: SetVariantMediaPayload,
  ) {
    await this.commands.execute<SetVariantMediaCommand, void>(
      new SetVariantMediaCommand(id, variantId, body),
    );
    return { id, variantId };
  }
}
