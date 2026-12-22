/** Ce compte encaisse pour cette société, depuis cet instant. */
export interface CardAccountLink {
  readonly account: string;
  readonly legalEntityId: string;
  readonly linkedAt: Date;
}

/**
 * **Les comptes rattachés à une société**, lus dans `payment.card_account_entity`
 * — prêts ou non : la disponibilité des secrets se lit à part
 * (`CardProviders.accounts()`).
 */
export abstract class EntityCardAccountsReader {
  /** Les noms des comptes rattachés, triés ; vide pour une société sans compte. */
  abstract accountsOf(legalEntityId: string): Promise<readonly string[]>;

  /** Tous les rattachements, du plus ancien au plus récent. */
  abstract links(): Promise<readonly CardAccountLink[]>;
}
