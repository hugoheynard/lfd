import {
  inHousePointageQuerySchema,
  pointInHouseOrdersPayloadSchema,
  type InHousePointageQuery,
  type InHousePointageView,
  type PointInHouseOrdersPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { PointInHouseOrdersCommand } from "../application/commands/point-in-house-orders.command.js";
import { GetInHousePointageQuery } from "../application/queries/get-in-house-pointage.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface du **pointage des commandes d'un restaurant** (voir
 * `documentation/comptabilite/facturation/commandes-a-zero-et-offertes.md`,
 * § 8) — à part du pointage par clôture : un restaurant n'a pas de
 * clôture de facturation. Sous `b2b_accounting_adjustments`, comme le
 * pointage : `GET` demande `:read`, `POST` demande `:write`. Dépointer reste
 * la route commune (`orders/:orderId/pointage/retraction`).
 */
@Controller("admin/accounting/adjustments/in-house")
@AdminSurface("b2b_accounting_adjustments")
export class AdminInHousePointageController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * Les commandes internes servies dans le mois, par restaurant : leur
   * pointage, leurs brouillons, leurs écarts, et ce qui reste à pointer.
   * 400 sur un mois mal écrit.
   */
  @Get()
  @AgentRead("Le pointage des commandes internes d'un mois, par restaurant maison")
  month(
    @Query(new ZodQuery<InHousePointageQuery>(inHousePointageQuerySchema))
    query: InHousePointageQuery,
  ): Promise<InHousePointageView> {
    return this.queries.execute<GetInHousePointageQuery, InHousePointageView>(
      new GetInHousePointageQuery(query.month),
    );
  }

  /**
   * « Pointer » ces commandes du restaurant, en un geste. Refusé EN ENTIER
   * (409) si une commande n'est pas une interne de ce restaurant dans ce
   * mois, n'est pas remise, est sur un arrêt ouvert ou attend une
   * proposition — la phrase nomme chacune ; une commande déjà pointée est
   * ignorée. 400 au-delà de 500 commandes. Une fois par intention
   * (`Idempotency-Key`) ; l'écran relit le mois.
   */
  @Post(":month/restaurants/:companyId/pointage")
  @HttpCode(HttpStatus.NO_CONTENT)
  async point(
    @Param("month") month: string,
    @Param("companyId") companyId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(pointInHouseOrdersPayloadSchema)) payload: PointInHouseOrdersPayload,
  ): Promise<void> {
    await this.commands.execute<PointInHouseOrdersCommand, void>(
      new PointInHouseOrdersCommand(
        companyId,
        month,
        payload.orderIds,
        payload.note,
        staffUserId,
        intentKey,
      ),
    );
  }
}
