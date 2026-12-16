import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { AssembleKitCommand } from "../application/assemble-kit.js";
import { DisassembleKitCommand } from "../application/disassemble-kit.js";
import { GetKitOrderQuery } from "../application/get-kit-order.js";
import type { KitOrderView } from "../application/kit-order-view.js";
import { ListKitOrdersQuery } from "../application/list-kit-orders.js";
import { kitOrderSchema, type KitOrderBody } from "./kit-payloads.js";

/**
 * **Assembler et désassembler des kits** (`plan-stock.md`, § 7.5), à une
 * adresse d'un entrepôt.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/kit-orders`. Des pièces,
 * aucune valeur : le droit est `folie_shop_stock`. Ce qu'ils valent est sous
 * `/folie-shop/admin/stock-value/kit-orders`.
 */
@Controller("admin/stock/kit-orders")
@AdminSurface("folie_shop_stock")
export class AdminKitOrdersController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les 200 derniers. */
  @Get()
  @AgentRead("Les assemblages et désassemblages de kits de la Folie Shop, les plus récents")
  list(): Promise<readonly KitOrderView[]> {
    return this.queries.execute<ListKitOrdersQuery, readonly KitOrderView[]>(
      new ListKitOrdersQuery(),
    );
  }

  @Get(":id")
  @AgentRead("Un assemblage de kits de la Folie Shop : où, combien, et quels composants")
  one(@Param("id") id: string): Promise<KitOrderView> {
    return this.queries.execute<GetKitOrderQuery, KitOrderView>(new GetKitOrderQuery(id));
  }

  @Post("assemble")
  async assemble(
    @Body(new ZodBody(kitOrderSchema)) body: KitOrderBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<AssembleKitCommand, string>(
      new AssembleKitCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Post("disassemble")
  async disassemble(
    @Body(new ZodBody(kitOrderSchema)) body: KitOrderBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DisassembleKitCommand, string>(
      new DisassembleKitCommand(body, staffUserId, intentKey),
    );
    return { id };
  }
}
