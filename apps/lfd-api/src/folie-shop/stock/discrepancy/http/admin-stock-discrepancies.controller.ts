import { Body, Controller, Get, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { z } from "zod";

import { type Labelled } from "../../../catalogue/channels/index.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ListOpenDiscrepanciesQuery } from "../application/list-open-discrepancies.js";
import { OpenDiscrepancyCountCommand } from "../application/open-discrepancy-count.js";
import type { OpenDiscrepancy } from "../domain/ports/stock-discrepancy.reader.js";

const SKUS_MAX = 500;

export const discrepancyCountSchema = z.strictObject({
  locationId: z.string().min(1),
  /** Absents ou `null` : tous les articles en écart de la boutique. */
  skus: z.array(z.string().min(1)).min(1).max(SKUS_MAX).nullable().default(null),
});
type DiscrepancyCountBody = z.infer<typeof discrepancyCountSchema>;

/**
 * **Les écarts ouverts par les ventes de boutique** (`plan-stock.md`, § 8), et
 * le geste qui ouvre l'inventaire qui les fermera.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/discrepancies`.
 */
@Controller("admin/stock/discrepancies")
@AdminSurface("folie_shop_stock")
export class AdminStockDiscrepanciesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead(
    "Les pièces vendues par une boutique de la Folie Shop au-delà de son stock connu, pas encore inventoriées",
  )
  open(): Promise<readonly Labelled<OpenDiscrepancy>[]> {
    return this.queries.execute<ListOpenDiscrepanciesQuery, readonly Labelled<OpenDiscrepancy>[]>(
      new ListOpenDiscrepanciesQuery(),
    );
  }

  /** Rend l'identifiant de l'inventaire ouvert. */
  @Post("count")
  async count(
    @Body(new ZodBody(discrepancyCountSchema)) body: DiscrepancyCountBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<OpenDiscrepancyCountCommand, string>(
      new OpenDiscrepancyCountCommand(body, staffUserId, intentKey),
    );
    return { id };
  }
}
