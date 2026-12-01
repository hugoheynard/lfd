/**
 * **Le réglage effectif d'une société qui commande** (plan
 * `reference-de-commande-du-client.md`, § 1) — la seule règle, que la passation
 * et l'écran lisent tous deux : la valeur propre de la société, sinon
 * « concerne aussi ses sites » de son principal au moment de la lecture,
 * sinon non. L'héritage n'a qu'un étage.
 *
 * @param own la valeur propre, `null` sans valeur propre (pas de ligne, ou dérogation retirée).
 * @param parentSitesInherit « concerne aussi ses sites » du principal ;
 *   `null` sans principal, ou principal jamais réglé.
 */
export function effectiveExternalOrderNumber(
  own: boolean | null,
  parentSitesInherit: boolean | null,
): boolean {
  return own ?? parentSitesInherit ?? false;
}
