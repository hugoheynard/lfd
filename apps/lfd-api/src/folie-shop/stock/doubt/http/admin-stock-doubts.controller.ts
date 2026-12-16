import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { RaiseStockDoubtCommand } from "../application/raise-stock-doubt.js";

export const raiseDoubtSchema = z.strictObject({
  /** L'entrepôt. */
  locationId: z.string().min(1),
  /** L'étagère trouvée vide. */
  binId: z.string().min(1),
  sku: z.string().min(1),
});
type RaiseDoubtBody = z.infer<typeof raiseDoubtSchema>;

/**
 * **« L'étagère est vide »** (`plan-stock.md`, § 10.4) : l'article passe en tête
 * de l'inventaire tournant, jusqu'à l'inventaire validé qui l'aura cherché.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/doubts`.
 */
@Controller("admin/stock/doubts")
@AdminSurface("folie_shop_stock")
export class AdminStockDoubtsController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @HttpCode(204)
  @Idempotent("un seul doute ouvert par article et par entrepôt : un renvoi le rafraîchit")
  async raise(@Body(new ZodBody(raiseDoubtSchema)) body: RaiseDoubtBody): Promise<void> {
    await this.commands.execute<RaiseStockDoubtCommand, void>(
      new RaiseStockDoubtCommand(body.locationId, body.binId, body.sku),
    );
  }
}
