const AMOUNT = /^(\d+)(?:[.,](\d+))?$/u;

/**
 * Un montant saisi → un **entier en unité mineure** de sa devise
 * (`plan-stock.md`, § 4.6) : « 12,5 » vaut 1250 en dollars (exposant 2), et
 * « 1200 » vaut 1200 en yens (exposant 0). Lu chiffre à chiffre, sans flottant.
 *
 * `null` si illisible, ou plus fin que la devise : « 1,234 » dollars est une
 * saisie à reprendre, pas un prix à arrondir.
 */
export function minorUnitsOf(raw: string, exponent: number): number | null {
  const match = AMOUNT.exec(raw.replace(/\s/gu, ''));
  if (match === null) {
    return null;
  }
  const [, whole = '', fraction = ''] = match;
  if (fraction.length > exponent) {
    return null;
  }
  const minor = Number(whole + fraction.padEnd(exponent, '0'));
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Pourquoi cette saisie n'est pas un montant de cette devise ; vide : elle en est un, ou rien n'est saisi. */
export function minorUnitsErrors(
  raw: string,
  exponent: number,
): readonly { readonly kind: string; readonly message: string }[] {
  if (raw.trim() === '' || minorUnitsOf(raw, exponent) !== null) {
    return [];
  }
  const message =
    exponent === 0
      ? 'Un nombre entier : cette devise n’a pas de centimes.'
      : `Un montant, avec ${String(exponent)} chiffres au plus après la virgule.`;
  return [{ kind: 'amount', message }];
}

/** Le même entier, tel qu'un champ le montre : « 12,50 ». */
export function minorUnitsField(minor: number, exponent: number): string {
  const digits = String(minor).padStart(exponent + 1, '0');
  const cut = digits.length - exponent;
  return exponent === 0 ? digits : `${digits.slice(0, cut)},${digits.slice(cut)}`;
}

/** « 1 234,50 USD » : le code de la devise, sans ambiguïté entre les dollars. */
export function minorUnitsLabel(minor: number, exponent: number, currencyCode: string): string {
  const [whole = '', fraction] = minorUnitsField(minor, exponent).split(',');
  const grouped = whole.replace(/\B(?=(?:\d{3})+$)/gu, '\u202f');
  return `${fraction === undefined ? grouped : `${grouped},${fraction}`}\u00a0${currencyCode}`;
}
