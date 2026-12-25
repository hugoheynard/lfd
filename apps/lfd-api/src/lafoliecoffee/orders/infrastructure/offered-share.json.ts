/**
 * **La part offerte d'un livré, en base** — `offered`, à côté de `sku` et `quantity`
 * dans la décision du départ comme dans le livré corrigé. Perdue à l'aller ou au
 * retour, un bon juste se réaligne faux : une pièce offerte serait facturée.
 */

/** Relit `offered` : absent se relit absent ; une forme impossible rend `null`. */
export function offeredRead(
  value: unknown,
  quantity: number,
): { readonly offered?: number } | null {
  if (value === undefined) {
    return {};
  }
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= quantity
    ? { offered: value }
    : null;
}

/** Écrit `offered`, seulement quand il est dit. */
export function offeredField(offered: number | undefined): { readonly offered?: number } {
  return offered === undefined ? {} : { offered };
}
