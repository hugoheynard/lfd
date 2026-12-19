import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { OpenSessions } from "../../../programme/channels/index.js";
import {
  funnelPassages,
  type FunnelPassage,
  type ScreenFunnelStep,
} from "../domain/funnel-step.js";
import { FunnelTally } from "../domain/ports/funnel-tally.js";

/** Une étape vue par l'écran, à une séance. */
export interface ScreenStep {
  readonly sessionId: string;
  readonly step: ScreenFunnelStep;
}

export class RecordScreenStepsCommand {
  constructor(readonly steps: readonly ScreenStep[]) {}
}

/**
 * **Les étapes que l'écran a vues** (`plan-e4.md`, § 5.7) : `viewed` et
 * `selected`, regroupées par l'écran en un seul appel — la base est facturée
 * à l'opération. Ne compte que les séances d'un événement en vente (publié ou
 * suspendu) ; une séance inconnue ou fermée se tait : la route ne répond rien
 * d'utile, elle ne sert pas à sonder le programme.
 *
 * @sans-journal Un compteur anonyme, sans auteur ni sujet : la ligne du
 * parcours EST la trace.
 */
@CommandHandler(RecordScreenStepsCommand)
export class RecordScreenStepsHandler implements ICommandHandler<RecordScreenStepsCommand, void> {
  constructor(
    private readonly sessions: OpenSessions,
    private readonly tally: FunnelTally,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ steps }: RecordScreenStepsCommand): Promise<void> {
    const at = this.clock.now();
    await this.unitOfWork.run(async () => {
      const passages: FunnelPassage[] = [];
      for (const sessionId of new Set(steps.map((step) => step.sessionId))) {
        const open = await this.sessions.of(sessionId);
        if (open === null || open.status === "closed") {
          continue;
        }
        const event = { legalEntityId: open.legalEntityId, eventId: open.eventId };
        for (const { step } of steps.filter((seen) => seen.sessionId === sessionId)) {
          passages.push(...funnelPassages(event, [sessionId], step, at));
        }
      }
      await this.tally.count(passages);
    });
  }
}
