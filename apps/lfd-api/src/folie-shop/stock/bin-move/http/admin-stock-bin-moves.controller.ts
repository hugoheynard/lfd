import { Body, Controller, Post } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { MoveBetweenBinsCommand } from "../application/move-between-bins.js";

const LINES_MAX = 500;

/** La forme seulement : les quantités et les adresses se refusent dans le domaine. */
export const binMovesSchema = z.strictObject({
  locationId: z.string().min(1),
  lines: z
    .array(
      z.strictObject({
        sku: z.string().min(1),
        fromBinId: z.string().min(1),
        toBinId: z.string().min(1),
        quantity: z.number(),
      }),
    )
    .min(1)
    .max(LINES_MAX),
});
type BinMovesBody = z.infer<typeof binMovesSchema>;

/**
 * **Le rangement** (`plan-stock.md`, § 5.2) : d'une adresse à une autre du
 * même emplacement.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/bin-moves`.
 */
@Controller("admin/stock/bin-moves")
@AdminSurface("folie_shop_stock")
export class AdminStockBinMovesController {
  constructor(private readonly commands: CommandBus) {}

  /** L'identifiant rendu est la source des mouvements au registre. */
  @Post()
  async move(
    @Body(new ZodBody(binMovesSchema)) body: BinMovesBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<MoveBetweenBinsCommand, string>(
      new MoveBetweenBinsCommand(body, staffUserId, intentKey),
    );
    return { id };
  }
}
