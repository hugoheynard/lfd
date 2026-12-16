import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import type { LeadScoreView } from "@lfd/backoffice-contracts";
import { ACTIVITY_TYPES } from "../../domain/activity-event.js";
import { ActivityRecorder } from "../../domain/ports/activity-recorder.js";
import { ArchivedCompaniesReader } from "../../domain/ports/archived-companies.reader.js";
import { LeadScoreReader } from "../../domain/ports/lead-score.reader.js";
import { cockpitQueue } from "../cockpit-queue.js";
import { RecordCockpitShownCommand } from "./record-cockpit-shown.command.js";

/**
 * Journalise **`reco.shown`** pour chaque coup affiché — on capture dès
 * maintenant ce qui a été montré au commercial (la boucle fermée
 * `reco.shown → action → outcome` sera exploitée en Phase 2). La journalisation
 * est **best-effort** (le recorder n'échoue jamais vers l'appelant) et
 * **idempotente par (sujet, fenêtre de recompute)** : rafraîchir le cockpit
 * dans la même fenêtre ne recompte pas l'affichage.
 *
 * Le sujet est cité par son id et par son NOM quand il en a un
 * (`subjectLabel`) : l'enseigne d'une société ou d'un lead démarché.
 */
@CommandHandler(RecordCockpitShownCommand)
export class RecordCockpitShownHandler implements ICommandHandler<RecordCockpitShownCommand, void> {
  constructor(
    private readonly reader: LeadScoreReader,
    private readonly recorder: ActivityRecorder,
    private readonly archived: ArchivedCompaniesReader,
  ) {}

  async execute(): Promise<void> {
    const leads = await cockpitQueue(this.reader, this.archived);
    await Promise.all(leads.map((lead) => this.logShown(lead, labelOf(lead))));
  }

  private logShown(lead: LeadScoreView, label: { readonly subjectLabel?: string }): Promise<void> {
    return this.recorder.record({
      type: ACTIVITY_TYPES.recoShown,
      subjectType: lead.subjectType,
      subjectId: lead.subjectId,
      idempotencyKey: `${ACTIVITY_TYPES.recoShown}:${lead.subjectType}:${lead.subjectId}:${lead.computedAt}`,
      // Le cockpit recommande, pas celui qui l'ouvre — et la clé ne dépend pas
      // de lui : seul le premier lecteur de la fenêtre aurait été inscrit.
      bySystem: true,
      payload: {
        ...label,
        play: lead.play,
        score: lead.score,
      },
    });
  }
}

/**
 * Le nom du sujet : le libellé du read-model — son enseigne —, sauf quand il
 * n'est que l'id faute de nom (`deriveActivations`).
 */
function labelOf(lead: LeadScoreView): { readonly subjectLabel?: string } {
  return lead.label === "" || lead.label === lead.subjectId ? {} : { subjectLabel: lead.label };
}
