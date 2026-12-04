import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../../platform/database/unit-of-work.js";
import { Stopwatch } from "../../../../../../platform/metrics/stopwatch.js";
import { Clock } from "../../../../../../platform/time/clock.js";
import { V1ConversionRunRepository } from "../../domain/ports/v1-conversion-run.repository.js";
import { V1PieceProver } from "../../domain/ports/v1-piece-prover.js";
import { V1ConversionRun } from "../../domain/v1-conversion-run.js";
import { reportRowOf } from "../v1-conversion-support.js";
import { RunV1ConversionDryRunCommand } from "./run-v1-conversion-dry-run.command.js";

/**
 * **L'essai à sec, complet par construction** : il compte les pièces v1
 * (au-delà du plafond, il refuse sans rien relire), les prouve toutes HORS
 * transaction — la preuve lit le stockage —, puis écrit le rapport, sa durée
 * et ce que le serveur en conclut (`clean`, `pieces`) sur la ligne d'état.
 * Aucune facture n'est touchée.
 *
 * @sans-journal un essai n'écrit que son rapport : il ne change aucune pièce, et le rapport se relit sur la page.
 */
@CommandHandler(RunV1ConversionDryRunCommand)
export class RunV1ConversionDryRunHandler implements ICommandHandler<
  RunV1ConversionDryRunCommand,
  void
> {
  constructor(
    private readonly prover: V1PieceProver,
    private readonly runs: V1ConversionRunRepository,
    private readonly stopwatch: Stopwatch,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  /** @throws {V1ConversionTooLargeError} plus de pièces v1 que le plafond. */
  async execute(): Promise<void> {
    V1ConversionRun.assertDryRunSize(await this.prover.countPieces());
    const elapsed = this.stopwatch.start();
    const report = (await this.prover.proveAll()).map(reportRowOf);
    const durationMs = Math.round(elapsed());
    const at = this.clock.now();
    await this.uow.run(async () => {
      const run = await this.runs.load();
      run.recordDryRun(at, report, durationMs);
      await this.runs.save(run);
    });
  }
}
