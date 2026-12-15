import { Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { RecomputeGuard } from "../../../../platform/auth/recompute.guard.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import {
  type LatenessSweepReport,
  SweepLateShipmentsCommand,
} from "../application/sweep-late-shipments.js";

/**
 * **Le balayage des retards** (`plan-stock.md`, § 4.4) : la même porte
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
    "balayage appelé par la machine sous RecomputeGuard, état relu : un retard déjà signalé porte sa ligne (shipment_lateness_notice, une par conteneur et par date prévue), et l'avis porte la même clé d'idempotence",
  )
  @HttpCode(200)
  sweep(): Promise<LatenessSweepReport> {
    return this.commands.execute<SweepLateShipmentsCommand, LatenessSweepReport>(
      new SweepLateShipmentsCommand(),
    );
  }
}
