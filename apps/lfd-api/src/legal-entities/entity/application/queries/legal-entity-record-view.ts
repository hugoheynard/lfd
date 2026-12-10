import type { LegalEntityRecordView } from "@lfd/contracts";

import type { StaffAuthors } from "../../../../staff/directory/domain/staff-author-directory.js";
import type { EntityRecord } from "../../../channels/readings/entity-records.js";

/**
 * Les références staff qu'une liste de fiches cite — l'auteur de chaque compte
 * en attente — pour les résoudre en UNE lecture de l'annuaire.
 */
export function proposerReferences(records: readonly EntityRecord[]): readonly string[] {
  return records.flatMap((record) =>
    record.pendingCreditorAccount === null ? [] : [record.pendingCreditorAccount.proposedByStaffId],
  );
}

/**
 * La fiche telle que le contrat la porte : le relevé de la société, et le nom
 * de l'auteur d'un compte en attente — `null` quand la fiche staff ne se
 * résout plus, l'écran affiche alors l'identifiant.
 */
export function toLegalEntityRecordView(
  record: EntityRecord,
  authors: StaffAuthors,
): LegalEntityRecordView {
  const pending = record.pendingCreditorAccount;
  return {
    ...record,
    pendingCreditorAccount:
      pending === null
        ? null
        : { ...pending, proposedByName: authors.nameOf(pending.proposedByStaffId) },
  };
}
