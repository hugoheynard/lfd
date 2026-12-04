import { IssuanceCalendar } from "../../../../../channels/calendar/index.js";
import { legacyV1State } from "../../../__tests__/v1-fixtures.js";
import { translateV1State } from "../../../translate-v1-body.js";
import { type ProvenV1Piece, V1BodyConverter } from "../../domain/ports/v1-body-converter.js";
import { V1ConversionRunRepository } from "../../domain/ports/v1-conversion-run.repository.js";
import { type ProvedV1Piece, V1PieceProver } from "../../domain/ports/v1-piece-prover.js";
import { V1ConversionRun, type V1ConversionRunSnapshot } from "../../domain/v1-conversion-run.js";
import { V1ConversionRacedError } from "../../domain/v1-conversion-errors.js";
import type { V1PieceOutcome } from "../../v1-piece-proof.js";

/** La ligne d'état en mémoire ; `saves` compte les écritures. */
export class InMemoryV1ConversionRuns extends V1ConversionRunRepository {
  saves = 0;
  private stored: V1ConversionRunSnapshot | null = null;

  load(): Promise<V1ConversionRun> {
    return Promise.resolve(
      this.stored === null ? V1ConversionRun.blank() : V1ConversionRun.restore(this.stored),
    );
  }

  save(run: V1ConversionRun): Promise<void> {
    this.saves += 1;
    this.stored = run.snapshot();
    return Promise.resolve();
  }

  current(): V1ConversionRunSnapshot | null {
    return this.stored;
  }
}

/** Les pièces que la preuve rend, posées par le test. */
export class ScriptedProver extends V1PieceProver {
  constructor(public pieces: readonly ProvedV1Piece[]) {
    super();
  }

  countPieces(): Promise<number> {
    return Promise.resolve(this.pieces.length);
  }

  proveAll(): Promise<readonly ProvedV1Piece[]> {
    return Promise.resolve(this.pieces);
  }
}

/** Garde ce qu'on lui donne ; `raceOn` simule une pièce convertie entre-temps. */
export class RecordingConverter extends V1BodyConverter {
  readonly converted: string[] = [];
  raceOn: string | null = null;

  convertAll(pieces: readonly ProvenV1Piece[]): Promise<void> {
    const raced = pieces.find((piece) => piece.number === this.raceOn);
    if (raced !== undefined) {
      return Promise.reject(new V1ConversionRacedError(raced.number));
    }
    this.converted.push(...pieces.map((piece) => piece.number));
    return Promise.resolve();
  }
}

/** Le calendrier du commerce : une réponse posée, ou une panne. */
export class ScriptedIssuanceCalendar extends IssuanceCalendar {
  answer: Date | null | "down" = null;

  forbiddenUntil(): Promise<Date | null> {
    return this.answer === "down"
      ? Promise.reject(new TypeError("le commerce ne répond pas"))
      : Promise.resolve(this.answer);
  }
}

/** Une pièce v1 prouvée à l'empreinte, sous un numéro. */
export function provenPiece(number: string): ProvedV1Piece {
  const converted = { ...translateV1State(legacyV1State()), id: `id-${number}`, number };
  const outcome: V1PieceOutcome = {
    number,
    level: "sha",
    archivedSha256: "a".repeat(64),
    renderedSha256: "a".repeat(64),
    differingImages: 0,
    converted,
  };
  return { invoiceId: converted.id, outcome };
}

/** Une pièce v1 non prouvée, sa première différence donnée. */
export function unprovenPiece(number: string): ProvedV1Piece {
  return {
    invoiceId: `id-${number}`,
    outcome: { number, level: "non_prouvee", logoChanged: true, firstDifference: "logo" },
  };
}
