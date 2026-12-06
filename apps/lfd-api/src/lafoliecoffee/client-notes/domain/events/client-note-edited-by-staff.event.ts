import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";

/**
 * Le type du fait. Préfixé `company.` : le journal range un fait dans son module
 * PAR SON PRÉFIXE (`growth/domain/activity-module.ts`), et `company.` y est déjà
 * rangé sous « comptes » — un `client_note.` n'appartiendrait à aucun module
 * (vérifié le 2026-09-15).
 */
export const CLIENT_NOTE_EDITED_BY_STAFF =
  "company.client_note_edited_by_staff" satisfies JournalFactType;

/** Ce que l'agent a fait au carnet. */
export type ClientNoteStaffAction =
  "note_added" | "note_revised" | "note_removed" | "notes_reordered";

/**
 * Un agent a modifié le carnet de notes d'un client.
 *
 * 🔴 **La charge ne porte AUCUN contenu** — ni titre, ni description, ni clé de
 * photo (`documentation/comptes-client/notes-du-commercial.md`). Le
 * journal est append-only : une note « supprimée définitivement » y resterait
 * lisible pour toujours. Le fait dit qui (la ligne de journal), quand, sur quel
 * client, quelle note et quel geste ; l'état courant du carnet dit le reste.
 *
 * **`noteId` est absent du réordonnancement**, et c'est voulu : le geste range
 * TOUT le carnet, aucune note n'en est le sujet. En nommer une serait faux ; les
 * nommer toutes recopierait l'ordre du carnet dans le journal, qui n'a pas à le
 * garder.
 *
 * Lot B du plan des phrases (2026-09-19) : la société part nommée en
 * `subjectLabel`, et ne se répète plus en `companyId` — elle est le sujet de la
 * ligne. `noteId` reste un identifiant nu : le nom d'une note est son titre,
 * c'est-à-dire du contenu.
 */

/** La société dont on touche le carnet : son id et son nom du moment. */
export interface ClientNoteCompany {
  readonly id: string;
  readonly name: string;
}
export class ClientNoteEditedByStaffEvent implements JournaledEvent {
  private constructor(
    readonly company: ClientNoteCompany,
    readonly noteId: string | null,
    readonly action: ClientNoteStaffAction,
  ) {}

  /** Un geste sur UNE note : ajoutée, refaite, supprimée. */
  static onNote(
    company: ClientNoteCompany,
    noteId: string,
    action: Exclude<ClientNoteStaffAction, "notes_reordered">,
  ): ClientNoteEditedByStaffEvent {
    return new ClientNoteEditedByStaffEvent(company, noteId, action);
  }

  /** Le carnet entier a été réordonné. */
  static reordered(company: ClientNoteCompany): ClientNoteEditedByStaffEvent {
    return new ClientNoteEditedByStaffEvent(company, null, "notes_reordered");
  }

  journalFact(): JournalFact {
    return {
      type: CLIENT_NOTE_EDITED_BY_STAFF,
      subjectType: "company",
      subjectId: this.company.id,
      payload:
        this.noteId === null
          ? { subjectLabel: this.company.name, action: this.action }
          : { subjectLabel: this.company.name, noteId: this.noteId, action: this.action },
    };
  }
}
