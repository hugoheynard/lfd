import type { V1ConversionCalendarView, V1ConversionStateView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { IssuanceCalendar } from "../../../../../channels/calendar/index.js";
import { Clock } from "../../../../../../platform/time/clock.js";
import { V1ConversionStateReader } from "../../domain/ports/v1-conversion-state.reader.js";
import { V1PieceProver } from "../../domain/ports/v1-piece-prover.js";
import { type IssuanceVerdict, V1_CONVERSION_MAX_PIECES } from "../../domain/v1-conversion-run.js";
import { issuanceVerdict } from "../v1-conversion-support.js";
import { V1ConversionStateQuery } from "./v1-conversion-state.query.js";

/**
 * Ce que la page Conversion des factures affiche avant tout clic : le nombre
 * de pièces v1 restantes (à lire avant l'essai, contre le plafond),
 * l'interrupteur, le calendrier — « injoignable » si le commerce ne répond
 * pas — et le rapport du dernier essai. Une interrupteur échu se lit fermé.
 */
@QueryHandler(V1ConversionStateQuery)
export class V1ConversionStateHandler implements IQueryHandler<
  V1ConversionStateQuery,
  V1ConversionStateView
> {
  constructor(
    private readonly state: V1ConversionStateReader,
    private readonly prover: V1PieceProver,
    private readonly calendar: IssuanceCalendar,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<V1ConversionStateView> {
    const at = this.clock.now();
    const [snapshot, remainingPieces, verdict] = await Promise.all([
      this.state.read(),
      this.prover.countPieces(),
      issuanceVerdict(this.calendar, at),
    ]);
    const open = snapshot.openedUntil !== null && at < snapshot.openedUntil;
    const { dryRun } = snapshot;
    return {
      remainingPieces,
      maxPieces: V1_CONVERSION_MAX_PIECES,
      openUntil: open && snapshot.openedUntil !== null ? snapshot.openedUntil.toISOString() : null,
      calendar: calendarView(verdict),
      lastDryRun:
        dryRun === null
          ? null
          : {
              at: dryRun.at.toISOString(),
              clean: dryRun.clean,
              pieces: dryRun.pieces,
              durationMs: dryRun.durationMs,
              report: dryRun.report,
            },
    };
  }
}

function calendarView(verdict: IssuanceVerdict): V1ConversionCalendarView {
  if (verdict.kind === "unreachable") {
    return { status: "unreachable" };
  }
  return verdict.forbiddenUntil === null
    ? { status: "open" }
    : { status: "forbidden", until: verdict.forbiddenUntil.toISOString() };
}
