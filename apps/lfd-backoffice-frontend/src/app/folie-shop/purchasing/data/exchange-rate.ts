/** La même forme que le serveur : six décimales au plus, virgule ou point. */
const RATE = /^\d+(?:[.,]\d{1,6})?$/u;
/** Un taux figé est écrit en millionièmes. */
const RATE_DECIMALS = 6;

/**
 * Un taux saisi « 1,0832 » → le texte que l'API attend, « 1.0832 » : combien
 * d'unités de la devise valent un euro (`plan-stock.md`, § 4.6). Jamais un
 * flottant. `null` si ce n'en est pas un.
 */
export function perEuroOf(raw: string): string | null {
  const text = raw.trim();
  return RATE.test(text) && /[1-9]/u.test(text) ? text.replace(',', '.') : null;
}

/** Pourquoi cette saisie n'est pas un taux ; vide : elle en est un, ou rien n'est saisi. */
export function perEuroErrors(
  raw: string,
): readonly { readonly kind: string; readonly message: string }[] {
  return raw.trim() === '' || perEuroOf(raw) !== null
    ? []
    : [
        {
          kind: 'rate',
          message: 'Un nombre comme 1,0832, avec six chiffres au plus après la virgule.',
        },
      ];
}

/** Des millionièmes écrits en texte → « 1,0832 ». */
export function microsLabel(micros: string): string {
  const digits = micros.padStart(RATE_DECIMALS + 1, '0');
  const cut = digits.length - RATE_DECIMALS;
  const decimals = digits.slice(cut).replace(/0+$/u, '');
  return decimals === '' ? digits.slice(0, cut) : `${digits.slice(0, cut)},${decimals}`;
}
