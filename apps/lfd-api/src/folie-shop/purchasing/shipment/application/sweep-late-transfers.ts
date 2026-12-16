import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { LateTransfersSweep } from "../../../stock/channels/index.js";
import type { LatenessSweepReport } from "./sweep-late-shipments.js";

export class SweepLateTransfersCommand {}

/**
 * Demande au stock de signaler ses transferts en retard (`plan-stock.md`,
 * § 10.2), dans la même passe nocturne que les conteneurs.
 *
 * @sans-journal geste machine : aucun fait métier ne change, seule la cloche sonne.
 */
@CommandHandler(SweepLateTransfersCommand)
export class SweepLateTransfersHandler implements ICommandHandler<
  SweepLateTransfersCommand,
  LatenessSweepReport
> {
  constructor(private readonly transfers: LateTransfersSweep) {}

  async execute(): Promise<LatenessSweepReport> {
    return { noticed: await this.transfers.sweep() };
  }
}
