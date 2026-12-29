/**
 * **L'activité d'une pièce libre** (`plan-facture-libre.md`, § 2.8) : écrite
 * dans la transaction de l'émission, pour la facture comme pour son avoir.
 * Le corps de la facture ne la porte pas : ce n'est pas une mention.
 */
export interface ManualInvoiceActivity {
  /** La pièce, identifiant OPAQUE du bloc `invoicing`. */
  readonly invoiceId: string;
  readonly activityId: string;
  readonly recordedAt: Date;
}

/** L'inscription, en écriture : la pièce est émise, son activité est celle-là. */
export abstract class ManualInvoiceActivityRecorder {
  abstract record(activity: ManualInvoiceActivity): Promise<void>;

  /**
   * L'activité d'une pièce, tenue jusqu'à la fin de la transaction : un avoir
   * l'hérite sans qu'un changement passe entre la lecture et son inscription.
   * `null` : pas une pièce libre.
   */
  abstract holdActivityOf(invoiceId: string): Promise<string | null>;
}

/** Le changement d'activité d'une facture libre et de ses avoirs, sous transaction. */
export abstract class ManualInvoiceReclassifier {
  /** Verrouille la facture ; rend son activité, ou `null` si ce n'est pas une pièce libre. */
  abstract lock(invoiceId: string): Promise<string | null>;
  abstract move(invoiceIds: readonly string[], activityId: string): Promise<void>;
}

/**
 * L'activité des pièces, en lecture, par lot d'identifiants — jamais une
 * jointure avec la facture. Une pièce absente est une pièce de bons :
 * l'appelant lui donne `BTOB_SALES_ACTIVITY_ID`.
 */
export abstract class ManualInvoiceActivitiesReader {
  /** Pièce → activité, pour les pièces libres parmi celles demandées. */
  abstract activitiesOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/** Une pièce libre et son activité. */
export interface ManualInvoicePiece {
  readonly invoiceId: string;
  readonly activityId: string;
}

/**
 * Les pièces libres — factures et avoirs —, pour la liste des factures
 * libres : leurs identifiants, que le bloc `invoicing` relit ensuite.
 */
export abstract class ManualInvoicePieces {
  /** Toutes, ou celles d'une activité. */
  abstract pieces(activityId?: string): Promise<readonly ManualInvoicePiece[]>;
}
