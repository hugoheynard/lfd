import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IssuanceCalendar } from "../../../../../channels/calendar/index.js";
import { UnitOfWork } from "../../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../../platform/time/clock.js";
import { type ProvenV1Piece, V1BodyConverter } from "../../domain/ports/v1-body-converter.js";
import { V1ConversionRunRepository } from "../../domain/ports/v1-conversion-run.repository.js";
import { type ProvedV1Piece, V1PieceProver } from "../../domain/ports/v1-piece-prover.js";
import {
  V1ConversionTimedOutError,
  V1ConversionUnprovenError,
} from "../../domain/v1-conversion-errors.js";
import { InvoiceBodyConvertedEvent } from "../../domain/v1-conversion-events.js";
import { issuanceVerdict } from "../v1-conversion-support.js";
import { ApplyV1ConversionCommand } from "./apply-v1-conversion.command.js";

/**
 * Le délai de la transaction de conversion : le corpus est borné à 100
 * pièces, et un dépassement devient un refus nommé, jamais un 500.
 */
export const V1_CONVERSION_TIMEOUT_MS = 30_000;

/**
 * **Convertit toutes les pièces v1, ou aucune** (`plan-conversion-au-back-office.md`,
 * § 4), dans cet ordre :
 *
 * 1. les refus, chacun nommé : fermé, calendrier (émission en cours, ou
 *    commerce muet), pas d'essai propre sur le même nombre de pièces ;
 * 2. la preuve de TOUTES les pièces, hors transaction (elle lit le
 *    stockage) ; une pièce non prouvée efface l'essai dans sa propre
 *    transaction, validée, puis lève — rien n'est converti ;
 * 3. UNE unité de travail, de 30 s au plus : relit interrupteur et
 *    calendrier, convertit chaque pièce sous `body_version = 1` (une pièce
 *    déjà convertie annule tout), publie un `invoice.body_converted` par
 *    pièce, et scelle l'intention.
 */
@CommandHandler(ApplyV1ConversionCommand)
export class ApplyV1ConversionHandler implements ICommandHandler<ApplyV1ConversionCommand, void> {
  constructor(
    private readonly runs: V1ConversionRunRepository,
    private readonly prover: V1PieceProver,
    private readonly converter: V1BodyConverter,
    private readonly calendar: IssuanceCalendar,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  async execute(command: ApplyV1ConversionCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "invoicing.v1-conversion-apply",
        subject: intentSubject("v1-conversion"),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.convert(seal),
    );
  }

  /**
   * @throws {V1ConversionClosedError}
   * @throws {V1ConversionCalendarUnreachableError}
   * @throws {V1ConversionForbiddenWindowError}
   * @throws {V1ConversionNoCleanDryRunError}
   * @throws {V1ConversionUnprovenError}
   * @throws {V1ConversionRacedError}
   * @throws {V1ConversionTimedOutError}
   */
  private async convert(seal: (result: void) => Promise<void>): Promise<void> {
    const at = this.clock.now();
    const run = await this.runs.load();
    run.assertConvertible(
      at,
      await issuanceVerdict(this.calendar, at),
      await this.prover.countPieces(),
    );
    const proven = await this.proveOrInvalidate(await this.prover.proveAll());
    await this.uow.run(
      async () => {
        const fresh = await this.runs.load();
        fresh.assertConvertible(at, await issuanceVerdict(this.calendar, at), proven.length);
        await this.converter.convertAll(proven, at);
        await this.events.publishTracedAll(proven.map((piece) => convertedEvent(piece, at)));
        await seal(undefined);
      },
      {
        timeoutMs: V1_CONVERSION_TIMEOUT_MS,
        onTimeout: () => new V1ConversionTimedOutError(V1_CONVERSION_TIMEOUT_MS),
      },
    );
  }

  /** Toutes prouvées : les rend. Sinon, efface l'essai (validé à part) et lève. */
  private async proveOrInvalidate(pieces: readonly ProvedV1Piece[]): Promise<ProvenV1Piece[]> {
    const proven: ProvenV1Piece[] = [];
    const unproven: { number: string; firstDifference: string }[] = [];
    for (const { outcome } of pieces) {
      if (outcome.level === "non_prouvee") {
        unproven.push({ number: outcome.number, firstDifference: outcome.firstDifference });
      } else {
        proven.push(outcome);
      }
    }
    if (unproven.length > 0) {
      await this.uow.run(async () => {
        const run = await this.runs.load();
        run.invalidateDryRun();
        await this.runs.save(run);
      });
      throw new V1ConversionUnprovenError(unproven);
    }
    return proven;
  }
}

function convertedEvent(piece: ProvenV1Piece, at: Date): InvoiceBodyConvertedEvent {
  const differingImages = piece.level === "sans_document" ? 0 : piece.differingImages;
  return new InvoiceBodyConvertedEvent(
    piece.converted.id,
    piece.number,
    piece.level,
    differingImages,
    at,
  );
}
