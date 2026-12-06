import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import type { DossierCopySettings } from "../entities/dossier-copy-settings.js";

/**
 * **Le fait des exemplaires du dossier** (Réglages › Production). La ligne ne
 * garde que le dernier état ; le journal est la seule mémoire de qui les a
 * changés.
 */
export const DOSSIER_COPY_SETTINGS_FACTS = {
  updated: "production_dossier_copy_settings.updated",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/** La charge dit l'état posé ET l'état remplacé, défauts compris. */
export class DossierCopySettingsUpdatedEvent implements JournaledEvent {
  constructor(
    readonly next: DossierCopySettings,
    readonly previous: DossierCopySettings,
  ) {}

  journalFact(): JournalFact {
    return {
      type: DOSSIER_COPY_SETTINGS_FACTS.updated,
      subjectType: "production_dossier_copy_settings",
      subjectId: "house",
      payload: { ...this.next.copies, previous: { ...this.previous.copies } },
    };
  }
}
