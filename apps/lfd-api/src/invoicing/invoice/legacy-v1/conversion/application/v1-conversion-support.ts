import { Logger } from "@nestjs/common";

import type { IssuanceCalendar } from "../../../../channels/calendar/index.js";
import type { ProvedV1Piece } from "../domain/ports/v1-piece-prover.js";
import type { IssuanceVerdict, V1ReportRow } from "../domain/v1-conversion-run.js";

const logger = new Logger("V1Conversion");

/**
 * Ce que le commerce répond sur son calendrier ; une panne devient
 * `unreachable` — la conversion est alors refusée, fermée par défaut — et se
 * journalise, jamais avalée.
 */
export async function issuanceVerdict(
  calendar: IssuanceCalendar,
  at: Date,
): Promise<IssuanceVerdict> {
  try {
    return { kind: "known", forbiddenUntil: await calendar.forbiddenUntil(at) };
  } catch (cause: unknown) {
    logger.error(
      `Le calendrier des émissions n'a pas répondu : ${cause instanceof Error ? cause.message : String(cause)}`,
    );
    return { kind: "unreachable" };
  }
}

/** La ligne du rapport d'essai d'une pièce prouvée (ou non). */
export function reportRowOf({ invoiceId, outcome }: ProvedV1Piece): V1ReportRow {
  switch (outcome.level) {
    case "sha":
    case "contenu":
      return {
        invoiceId,
        number: outcome.number,
        level: outcome.level,
        logoChanged: false,
        firstDifference: null,
        differingImages: outcome.differingImages,
      };
    case "sans_document":
      return {
        invoiceId,
        number: outcome.number,
        level: "sans_document",
        logoChanged: false,
        firstDifference: null,
        differingImages: 0,
      };
    case "non_prouvee":
      return {
        invoiceId,
        number: outcome.number,
        level: "non_prouvee",
        logoChanged: outcome.logoChanged,
        firstDifference: outcome.firstDifference,
        differingImages: 0,
      };
  }
}
