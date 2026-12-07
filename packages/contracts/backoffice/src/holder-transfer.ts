/**
 * La réponse de « Changer l'adresse du détenteur »
 * (`POST admin/companies/:companyId/holder/transfer`) : changer l'adresse du
 * détenteur transfère la détention au compte de la nouvelle adresse.
 *
 * Elle ne dit que ce que l'écran ne peut pas deviner : si quelque chose a
 * bougé, et si l'e-mail d'accès est parti.
 */
export interface HolderTransferredView {
  /** `unchanged` : l'adresse saisie est déjà celle du compte détenteur. */
  readonly outcome: "unchanged" | "transferred";
  /** Faux si l'e-mail au nouveau détenteur n'a pas été accepté, ou n'avait pas à partir. */
  readonly mailAccepted: boolean;
}
