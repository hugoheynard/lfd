import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import type { LedgerExportState } from "../entities/ledger-export.js";
import { ACCOUNTING_FACTS } from "./accounting-facts.js";

/** Un fichier de l'export comptable est généré. Sujet : la société émettrice. */
export class LedgerExportCreatedEvent implements JournaledEvent {
  constructor(
    readonly ledgerExport: LedgerExportState,
    readonly entityName: string,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.ledgerExportCreated,
      subjectType: "legal_entity",
      subjectId: this.ledgerExport.legalEntityId,
      occurredAt: this.ledgerExport.createdAt,
      payload: {
        subjectLabel: this.entityName,
        reference: this.ledgerExport.reference,
        pieceCount: this.ledgerExport.pieces.length,
      },
    };
  }
}
