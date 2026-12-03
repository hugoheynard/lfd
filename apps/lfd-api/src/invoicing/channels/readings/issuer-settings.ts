/** Les réglages d'émission d'une société, tels que le bloc les garde. */
export interface IssuerSettingsRecord {
  readonly legalEntityId: string;
  /** `null` : pas encore posé, la société n'émet pas. */
  readonly invoicePrefix: string | null;
  readonly invoiceLatePenaltyRateBasisPoints: number | null;
  readonly invoiceRecoveryIndemnityCents: number | null;
  readonly invoiceEarlyPaymentDiscount: string | null;
  readonly transferDueDaysAfterIssue: number;
  readonly version: number;
  /** Une pièce au moins est émise : le préfixe est gelé. */
  readonly invoicesIssued: boolean;
}

/** **Les réglages de l'émetteur** de plusieurs sociétés — la fiche de la société. */
export abstract class IssuerSettings {
  /** Une société sans réglages est absente de la réponse. */
  abstract of(legalEntityIds: readonly string[]): Promise<readonly IssuerSettingsRecord[]>;
}
