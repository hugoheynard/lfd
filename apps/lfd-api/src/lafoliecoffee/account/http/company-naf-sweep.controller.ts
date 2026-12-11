import { Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { Public } from "../../../platform/auth/public.decorator.js";
import { RecomputeGuard } from "../../../platform/auth/recompute.guard.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import {
  type MissingNafReport,
  SweepMissingNafCommand,
} from "../application/commands/sweep-missing-naf.command.js";

/**
 * Endpoint **batch** du rattrapage des codes NAF : la porte machine-à-machine
 * des balayages (`RecomputeGuard` et son jeton), appelée par la passe nocturne
 * (`QUALITY_UPLOAD_SWEEP_CRON`, `container/worker.ts`).
 */
@Controller("admin/company-naf/sweep")
@Public()
@UseGuards(RecomputeGuard)
export class CompanyNafSweepController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "balayage appelé par la machine sous RecomputeGuard : il ne remplit que les codes NAF vides ; rejoué, il ne retrouve plus ceux qu'il a remplis",
  )
  @HttpCode(200)
  sweep(): Promise<MissingNafReport> {
    return this.commands.execute<SweepMissingNafCommand, MissingNafReport>(
      new SweepMissingNafCommand(),
    );
  }
}
