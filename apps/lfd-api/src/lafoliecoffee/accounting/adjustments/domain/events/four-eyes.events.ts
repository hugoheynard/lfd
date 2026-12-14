import type { JournaledEvent, JournalFact } from "../../../../../platform/journal/journal-fact.js";

/** Le nom du réglage, tel que le journal le cite : une ligne unique n'en a pas d'autre. */
const FOUR_EYES_LABEL = "Validation à quatre yeux";

/**
 * « Validation à quatre yeux », allumée ou éteinte. Éteinte, une seule
 * personne applique une correction d'argent : « qui l'a éteinte » est la
 * première question le jour où une correction surprend.
 */
export class AdjustmentFourEyesSetEvent implements JournaledEvent {
  constructor(
    readonly from: boolean | null,
    readonly to: boolean,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "accounting_settings.four_eyes_set",
      subjectType: "accounting_settings",
      subjectId: "four_eyes",
      payload: { subjectLabel: FOUR_EYES_LABEL, from: this.from, to: this.to },
    };
  }
}
