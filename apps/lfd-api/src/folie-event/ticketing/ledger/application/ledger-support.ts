import type { FolieEventLedgerSettingsView } from "@lfd/backoffice-contracts";

import type { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import type { CompanyWall } from "../../../programme/channels/index.js";
import { LedgerEntityNotFoundError } from "../domain/ledger-errors.js";
import type { LedgerSettingsState } from "../domain/ledger-settings.js";
import type { LedgerEntity } from "./journal-backlog.js";

/**
 * La société demandée, nommée — si la personne la gère. Inconnue ou hors du
 * mur, la même réponse.
 *
 * @throws {LedgerEntityNotFoundError}
 */
export async function walledEntity(
  wall: CompanyWall,
  names: EntityNames,
  legalEntityId: string,
): Promise<LedgerEntity> {
  if (!wall.includes(legalEntityId)) {
    throw new LedgerEntityNotFoundError();
  }
  const name = (await names.namesOf([legalEntityId])).get(legalEntityId);
  if (name === undefined) {
    throw new LedgerEntityNotFoundError();
  }
  return { id: legalEntityId, name };
}

export function settingsView(
  legalEntityId: string,
  state: LedgerSettingsState | null,
): FolieEventLedgerSettingsView {
  return {
    legalEntityId,
    settings:
      state === null
        ? null
        : {
            journalCode: state.journalCode,
            personAccount: state.personAccount,
            businessAccount: state.businessAccount,
            salesAccounts: state.salesAccounts,
            vatAccounts: state.vatAccounts,
            journalLocked: state.journalLocked,
            updatedAt: state.updatedAt.toISOString(),
          },
  };
}
