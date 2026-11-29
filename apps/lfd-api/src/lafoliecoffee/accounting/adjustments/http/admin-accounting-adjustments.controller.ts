import {
  recordHandoverAdjustmentPayloadSchema,
  type CreatedIdResponse,
  type RecordHandoverAdjustmentPayload,
  type UnconfirmedDeliveriesView,
} from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ListUnconfirmedDeliveriesQuery } from "../../application/queries/list-unconfirmed-deliveries.query.js";
import { RecordHandoverAfterTheFactCommand } from "../application/commands/record-handover-after-the-fact.command.js";

/**
 * Surface des **rattrapages de la comptabilité**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 19 et § 21). Sous `b2b_accounting_adjustments` : `GET` demande `:read`,
 * `POST` demande `:write` (déduit du verbe).
 */
@Controller("admin/accounting/adjustments")
@AdminSurface("b2b_accounting_adjustments")
export class AdminAccountingAdjustmentsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * « À constater » : les bons servis avant aujourd'hui que personne n'a
   * constatés — la lecture de la facture du mois, sous le droit de la page.
   */
  @Get("unconfirmed-deliveries")
  unconfirmedDeliveries(): Promise<UnconfirmedDeliveriesView> {
    return this.queries.execute<ListUnconfirmedDeliveriesQuery, UnconfirmedDeliveriesView>(
      new ListUnconfirmedDeliveriesQuery(),
    );
  }

  /**
   * « Enregistrer le retrait » d'une commande servie que personne n'a
   * constaté : le retrait l'atteste à l'heure déclarée (ou « heure non
   * connue »), la trace s'écrit, la cloche prévient qui tient `:read`. Rend
   * l'id du rattrapage ; l'écran relit la liste. Une fois par intention
   * (`Idempotency-Key`). 409 qui nomme l'empêchement (déjà retirée,
   * annulée…), 400 sur une heure ou un motif hors bornes.
   */
  @Post("orders/:orderId/handover")
  @HttpCode(HttpStatus.CREATED)
  async recordHandover(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(recordHandoverAdjustmentPayloadSchema))
    payload: RecordHandoverAdjustmentPayload,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<RecordHandoverAfterTheFactCommand, string>(
      new RecordHandoverAfterTheFactCommand(
        orderId,
        staffUserId,
        intentKey,
        payload.reasonCode,
        payload.reason,
        payload.handedOverAt === null ? null : new Date(payload.handedOverAt),
      ),
    );
    return { id };
  }
}
