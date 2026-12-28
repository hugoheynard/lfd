/** Une société pour laquelle un compte de carte encaisse. */
export interface CardAccountEntityView {
  readonly legalEntityId: string;
  /** Quand elle a été rattachée, ISO. */
  readonly linkedAt: string;
}

/**
 * **Un compte d'encaissement par carte** du registre, et les sociétés pour
 * lesquelles il encaisse (`/payment/admin/card-accounts`,
 * `documentation/folie-event/plan-e4.md`, § 14.1). Un rattachement ne se retire pas.
 */
export interface CardAccountView {
  readonly account: string;
  /** Ses clés sont posées : il peut encaisser. */
  readonly ready: boolean;
  readonly entities: readonly CardAccountEntityView[];
}
