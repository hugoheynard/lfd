import type { JournalFact, JournaledEvent } from "../../../../../platform/journal/journal-fact.js";

/** Le sujet de l'interrupteur : la ligne d'état unique. */
const RUN_SUBJECT = "invoice_v1_conversion";
const RUN_ID = "v1";
const RUN_LABEL = "Conversion des factures v1";

/** La conversion est ouverte jusqu'à `until` ; l'essai précédent est effacé. */
export class V1ConversionOpenedEvent implements JournaledEvent {
  constructor(
    readonly at: Date,
    readonly until: Date,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "invoice.v1_conversion_opened",
      subjectType: RUN_SUBJECT,
      subjectId: RUN_ID,
      occurredAt: this.at,
      payload: { subjectLabel: RUN_LABEL, expiresAt: this.until.toISOString() },
    };
  }
}

/** Le corps d'une pièce v1 est réécrit en v2, sur sa preuve. */
export class InvoiceBodyConvertedEvent implements JournaledEvent {
  constructor(
    readonly invoiceId: string,
    readonly number: string,
    readonly proofLevel: "sha" | "contenu" | "sans_document",
    readonly differingImages: number,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "invoice.body_converted",
      subjectType: "invoice",
      subjectId: this.invoiceId,
      occurredAt: this.at,
      payload: {
        subjectLabel: this.number,
        proofLevel: this.proofLevel,
        differingImages: this.differingImages,
      },
    };
  }
}
