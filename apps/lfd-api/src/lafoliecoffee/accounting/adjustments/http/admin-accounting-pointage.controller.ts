import {
  livePointagesQuerySchema,
  type LivePointagesQuery,
  type LivePointagesView,
  pointageClosurePayerQuerySchema,
  pointageClosuresQuerySchema,
  pointageDayQuerySchema,
  pointageMonthQuerySchema,
  type PointageDayQuery,
  type PointageDayView,
  type PointageMonthQuery,
  type PointageMonthView,
  pointOrdersPayloadSchema,
  type PointageClosurePayerQuery,
  type PointageClosurePayerView,
  type PointageClosuresQuery,
  type PointageClosuresView,
  type PointOrdersPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { PointOrdersCommand } from "../application/commands/point-orders.command.js";
import { RetractPointageCommand } from "../application/commands/retract-pointage.command.js";
import { GetPointageClosurePayerQuery } from "../application/queries/get-pointage-closure-payer.query.js";
import { ListLivePointagesQuery } from "../application/queries/list-live-pointages.query.js";
import { GetPointageDayQuery } from "../application/queries/get-pointage-day.query.js";
import { ListPointageClosuresQuery } from "../application/queries/list-pointage-closures.query.js";
import { ListPointageDaysQuery } from "../application/queries/list-pointage-days.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface du **pointage avant facture**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) — la vue par clôture, et pointer ou dépointer. Sous
 * `b2b_accounting_adjustments`, comme les rattrapages : `GET` demande
 * `:read`, `POST` demande `:write`. Émettre la facture d'une clôture
 * retenue reste la route de la facture (`admin/accounting/monthly-invoices`,
 * `b2b_accounting:write`).
 */
@Controller("admin/accounting/adjustments")
@AdminSurface("b2b_accounting_adjustments")
export class AdminAccountingPointageController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * Les clôtures de l'entité dont l'instant tombe dans `[from, to[` (jours de
   * Paris), au plus douze : par facture, ses bons, ce qui reste à pointer, le
   * verdict et la date limite d'une facture retenue. 404 sur une entité
   * inconnue ; 400 sur une fenêtre mal écrite.
   */
  @Get("closures")
  @AgentRead(
    "Le pointage par clôture de facturation : les bons de chaque facture et ce qui reste à pointer",
  )
  closures(
    @Query(new ZodQuery<PointageClosuresQuery>(pointageClosuresQuerySchema))
    query: PointageClosuresQuery,
  ): Promise<PointageClosuresView> {
    return this.queries.execute<ListPointageClosuresQuery, PointageClosuresView>(
      new ListPointageClosuresQuery(query.entityId, query.from, query.to),
    );
  }

  /**
   * Le calendrier de la vue par jour : pour chaque jour du mois qui a des bons
   * pas encore facturés, « entièrement pointé » ou « à pointer ». Une seule
   * lecture pour le mois. 404 sur une entité inconnue ; 400 sur un mois mal écrit.
   */
  @Get("days")
  @AgentRead("Le calendrier du pointage d'un mois : chaque jour entièrement pointé ou non")
  days(
    @Query(new ZodQuery<PointageMonthQuery>(pointageMonthQuerySchema)) query: PointageMonthQuery,
  ): Promise<PointageMonthView> {
    return this.queries.execute<ListPointageDaysQuery, PointageMonthView>(
      new ListPointageDaysQuery(query.entityId, query.month),
    );
  }

  /**
   * Un jour de la vue par jour : les clôtures qui prendront les bons reçus ce
   * jour, réduites à ces bons. 404 sur une entité inconnue ; 400 sur un jour
   * mal écrit.
   */
  @Get("day")
  @AgentRead("Le pointage d'un jour : les bons reçus ce jour, par clôture")
  day(
    @Query(new ZodQuery<PointageDayQuery>(pointageDayQuerySchema)) query: PointageDayQuery,
  ): Promise<PointageDayView> {
    return this.queries.execute<GetPointageDayQuery, PointageDayView>(
      new GetPointageDayQuery(query.entityId, query.day),
    );
  }

  /**
   * Lesquelles de ces commandes sont pointées — la colonne « Pointée » des
   * listes de commandes, une lecture par page. 400 au-delà de 200 commandes.
   */
  @Get("pointages")
  @AgentRead("Lesquelles des commandes données sont pointées, deux cents au plus")
  pointages(
    @Query(new ZodQuery<LivePointagesQuery>(livePointagesQuerySchema)) query: LivePointagesQuery,
  ): Promise<LivePointagesView> {
    return this.queries.execute<ListLivePointagesQuery, LivePointagesView>(
      new ListLivePointagesQuery(query.orderIds),
    );
  }

  /**
   * Un payeur dans sa clôture : ses factures, leurs bons, leur pointage et
   * leurs écarts. 400 sur un instant qui n'est pas une clôture de l'entité.
   */
  @Get("closures/:closesAt/companies/:companyId")
  @AgentRead("Le pointage d'un client dans une clôture : factures, bons et écarts")
  closurePayer(
    @Param("closesAt") closesAt: string,
    @Param("companyId") companyId: string,
    @Query(new ZodQuery<PointageClosurePayerQuery>(pointageClosurePayerQuerySchema))
    query: PointageClosurePayerQuery,
  ): Promise<PointageClosurePayerView> {
    return this.queries.execute<GetPointageClosurePayerQuery, PointageClosurePayerView>(
      new GetPointageClosurePayerQuery(query.entityId, closesAt, companyId),
    );
  }

  /**
   * « Pointer » ces bons du payeur, en un geste. Refusé EN ENTIER (409) si un
   * bon a un écart, n'est dans aucune facture à venir ou est d'un autre
   * client — la phrase nomme chaque bon fautif ; un bon déjà pointé est
   * ignoré. 400 au-delà de 500 bons. Une fois par intention
   * (`Idempotency-Key`) ; l'écran relit la clôture.
   */
  @Post("closures/:closesAt/companies/:companyId/pointage")
  @HttpCode(HttpStatus.NO_CONTENT)
  async point(
    @Param("closesAt") closesAt: string,
    @Param("companyId") companyId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(pointOrdersPayloadSchema)) payload: PointOrdersPayload,
  ): Promise<void> {
    await this.commands.execute<PointOrdersCommand, void>(
      new PointOrdersCommand(
        companyId,
        closesAt,
        payload.orderIds,
        payload.note,
        staffUserId,
        intentKey,
      ),
    );
  }

  /**
   * « Dépointer » un bon : il redevient « à pointer ». 404 sans pointage en
   * cours. Une fois par intention (`Idempotency-Key`).
   */
  @Post("orders/:orderId/pointage/retraction")
  @HttpCode(HttpStatus.NO_CONTENT)
  async retract(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RetractPointageCommand, void>(
      new RetractPointageCommand(orderId, staffUserId, intentKey),
    );
  }
}
