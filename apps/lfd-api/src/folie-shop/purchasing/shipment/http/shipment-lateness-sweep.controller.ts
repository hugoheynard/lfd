import { Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { RecomputeGuard } from "../../../../platform/auth/recompute.guard.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import {
  type LatenessSweepReport,
  SweepLateShipmentsCommand,
} from "../application/sweep-late-shipments.js";
import { SweepLateTransfersCommand } from "../application/sweep-late-transfers.js";

/** `noticed` : les conteneurs ; `transfersNoticed` : les transferts (§ 10.2). */
export interface NightlyLatenessReport extends LatenessSweepReport {
  readonly transfersNoticed: number;
}

/**
 * **Le balayage des retards** (`plan-stock.md`, § 4.4, § 10.2) : les
 * conteneurs, puis les transferts. La même porte
 * machine-à-machine que `admin/outbox/sweep`, le `RecomputeGuard` et son
 * jeton, présentés par la passe nocturne du Worker (`container/worker.ts`).
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/shipments/lateness-sweep`.
 */
@Controller("admin/shipments/lateness-sweep")
@Public()
@UseGuards(RecomputeGuard)
export class ShipmentLatenessSweepController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "balayage appelé par la machine sous RecomputeGuard, état relu : un retard déjà signalé porte sa ligne (shipment_lateness_notice, stock_transfer_lateness_notice : une par conteneur ou transfert et par date prévue), et l'avis porte la même clé d'idempotence",
  )
  @HttpCode(200)
  async sweep(): Promise<NightlyLatenessReport> {
    const { noticed } = await this.commands.execute<SweepLateShipmentsCommand, LatenessSweepReport>(
      new SweepLateShipmentsCommand(),
    );
    const transfers = await this.commands.execute<SweepLateTransfersCommand, LatenessSweepReport>(
      new SweepLateTransfersCommand(),
    );
    return { noticed, transfersNoticed: transfers.noticed };
  }
}
