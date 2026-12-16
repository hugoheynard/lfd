import {
  type OrderCutoffSettingsPatch,
  orderCutoffSettingsPatchSchema,
  type OrderCutoffSettingsView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Patch } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetOrderCutoffSettingsQuery } from "../application/get-order-cutoff-settings.query.js";
import { UpdateOrderCutoffSettingsCommand } from "../application/update-order-cutoff-settings.command.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Le **jour même** — Réglages › Commandes › Jour même (§8.3 ; sa page depuis
 * le 2026-10-21). Sous `lfc_order_settings`, comme l'heure limite.
 *
 * `GET` rend la vue ; `PATCH` (`204`) prend une rustine de
 * `orderCutoffSettingsPatchSchema` : le jour même, l'heure limite du réassort
 * pour demain (lot R3a, 2026-10-21), les délais des relances (2026-10-25) et
 * les réglages du circuit du jour J (lot L3, 2026-11-02). L'interrupteur
 * de l'heure limite générale (`enabled`) est retiré le 2026-10-21
 * (`limites-de-commande/plan-une-seule-heure.md` §5) : une charge qui le porte
 * est refusée en 400.
 */
@Controller("admin/order-cutoff-settings")
@AdminSurface("lfc_order_settings")
export class AdminOrderCutoffSettingsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les réglages de la commande pour le jour même")
  read(): Promise<OrderCutoffSettingsView> {
    return this.queries.execute<GetOrderCutoffSettingsQuery, OrderCutoffSettingsView>(
      new GetOrderCutoffSettingsQuery(),
    );
  }

  @Patch()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose des valeurs : rejouée, la même requête trouve un réglage égal (sameAs) et ne sauve ni ne journalise",
  )
  async update(
    @Body(new ZodBody(orderCutoffSettingsPatchSchema)) patch: OrderCutoffSettingsPatch,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<UpdateOrderCutoffSettingsCommand, void>(
      new UpdateOrderCutoffSettingsCommand(patch, staffUserId),
    );
  }
}
