import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { MoveAllocationCommand } from "../application/move-allocation.js";
import {
  ProposeAllocationQuery,
  type AllocationProposalLine,
} from "../application/propose-allocation.js";
import {
  moveAllocationSchema,
  proposeAllocationSchema,
  type MoveAllocationBody,
  type ProposeAllocationBody,
} from "./allocation-payloads.js";

/**
 * **L'allocation à la boutique en ligne**, et son inverse (`plan-stock.md`,
 * § 5.1) : immédiate, sans transit.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/allocations`. Des
 * pièces, aucune valeur.
 */
@Controller("admin/stock/allocations")
@AdminSurface("folie_shop_stock")
export class AdminStockAllocationsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les adresses proposées, SKU par SKU ; l'équipe les renvoie telles quelles, ou d'autres. */
  @Post("proposal")
  @HttpCode(200)
  @Idempotent("une lecture : la proposition n'écrit rien, elle est en POST pour porter ses lignes")
  propose(
    @Body(new ZodBody(proposeAllocationSchema)) body: ProposeAllocationBody,
  ): Promise<readonly AllocationProposalLine[]> {
    return this.queries.execute<ProposeAllocationQuery, readonly AllocationProposalLine[]>(
      new ProposeAllocationQuery(body.onlineLocationId, body.direction, body.lines),
    );
  }

  /** L'identifiant rendu est la source des mouvements au registre. */
  @Post()
  async move(
    @Body(new ZodBody(moveAllocationSchema)) body: MoveAllocationBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<MoveAllocationCommand, string>(
      new MoveAllocationCommand(body, staffUserId, intentKey),
    );
    return { id };
  }
}
