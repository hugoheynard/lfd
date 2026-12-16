import {
  adjustLoyaltyPointsPayloadSchema,
  cancelLoyaltyVoucherPayloadSchema,
  setLoyaltySettingsPayloadSchema,
  type AdjustLoyaltyPointsPayload,
  type CancelLoyaltyVoucherPayload,
  type LoyaltyBalanceView,
  type LoyaltySettingsView,
  type LoyaltyVoucherView,
  type SetLoyaltySettingsPayload,
} from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { AdjustLoyaltyPointsCommand } from "../application/commands/adjust-loyalty-points.command.js";
import { CancelLoyaltyVoucherCommand } from "../application/commands/cancel-loyalty-voucher.command.js";
import { SetLoyaltySettingsCommand } from "../application/commands/set-loyalty-settings.command.js";
import { GetLoyaltySettingsQuery } from "../application/queries/get-loyalty-settings.query.js";
import { ListLoyaltyBalancesQuery } from "../application/queries/list-loyalty-balances.query.js";
import { ListLoyaltyVouchersQuery } from "../application/queries/list-loyalty-vouchers.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Gestion Boutique › Fidélité** (plan `plan-points-de-fidelite.md`, lot B) :
 * le réglage du programme, les soldes, les bons, l'ajustement motivé et
 * l'annulation d'un bon. Droit `lfc_loyalty` depuis le 2026-10-16 (plan
 * `plan-fidelite-en-gestion-boutique.md`, F2) : la comptabilité ne la garde
 * pas, et la route a quitté `admin/accounting/` — le chemin aurait menti.
 * L'action se déduit du verbe (`GET` → lecture, le reste → écriture).
 */
@Controller("admin/loyalty")
@AdminSurface("lfc_loyalty")
export class AdminLoyaltyController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get("settings")
  @AgentRead("Les réglages du programme de fidélité")
  readSettings(): Promise<LoyaltySettingsView> {
    return this.queries.execute<GetLoyaltySettingsQuery, LoyaltySettingsView>(
      new GetLoyaltySettingsQuery(),
    );
  }

  /** Le réglage entier : aucune valeur n'a de défaut. N'altère aucun bon émis. */
  @Put("settings")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose des valeurs : rejouée, la même requête trouve un réglage égal (equals) et ne sauve ni ne journalise",
  )
  async writeSettings(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(setLoyaltySettingsPayloadSchema)) payload: SetLoyaltySettingsPayload,
  ): Promise<void> {
    await this.commands.execute<SetLoyaltySettingsCommand, void>(
      new SetLoyaltySettingsCommand(payload, staffUserId),
    );
  }

  @Get("balances")
  @AgentRead("Les soldes de points de fidélité des clients")
  balances(): Promise<readonly LoyaltyBalanceView[]> {
    return this.queries.execute<ListLoyaltyBalancesQuery, readonly LoyaltyBalanceView[]>(
      new ListLoyaltyBalancesQuery(),
    );
  }

  @Get("vouchers")
  @AgentRead("Les bons de fidélité émis, du plus récent au plus ancien")
  vouchers(): Promise<readonly LoyaltyVoucherView[]> {
    return this.queries.execute<ListLoyaltyVouchersQuery, readonly LoyaltyVoucherView[]>(
      new ListLoyaltyVouchersQuery(),
    );
  }

  /** Un ajustement motivé — une fois par intention (`Idempotency-Key`). */
  @Post("adjustments")
  @HttpCode(HttpStatus.NO_CONTENT)
  async adjust(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(adjustLoyaltyPointsPayloadSchema)) payload: AdjustLoyaltyPointsPayload,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<AdjustLoyaltyPointsCommand, void>(
      new AdjustLoyaltyPointsCommand(
        payload.holderKind,
        payload.holderId,
        payload.points,
        payload.reason,
        staffUserId,
        intentKey,
      ),
    );
  }

  /** Annule un bon disponible ; ses points reviennent au titulaire. */
  @Post("vouchers/:id/cancel")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition : rejouée, le bon relu sous le verrou de son titulaire est déjà annulé et l'agrégat refuse (409 LoyaltyVoucherNotAvailableError) avant tout tirage d'identifiant ni écriture ; l'index unique de la ligne de recrédit tient la même règle en base",
  )
  async cancel(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Body(new ZodBody(cancelLoyaltyVoucherPayloadSchema)) payload: CancelLoyaltyVoucherPayload,
  ): Promise<void> {
    await this.commands.execute<CancelLoyaltyVoucherCommand, void>(
      new CancelLoyaltyVoucherCommand(id, payload.reason, staffUserId),
    );
  }
}
