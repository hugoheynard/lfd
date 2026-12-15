const COUNTRIES = new Intl.DisplayNames('fr', { type: 'region', fallback: 'none' });
const CURRENCIES = new Intl.DisplayNames('fr', { type: 'currency', fallback: 'none' });

/**
 * Le nom français d'un pays ou d'une devise, d'après son code ; `null` si le
 * navigateur ne le connaît pas. Une aide à la relecture seulement : les listes
 * admises sont au serveur, qui refuse dans ses mots.
 */
export function countryName(code: string): string | null {
  return /^[A-Z]{2}$/u.test(code) ? (COUNTRIES.of(code) ?? null) : null;
}

export function currencyName(code: string): string | null {
  return /^[A-Z]{3}$/u.test(code) ? (CURRENCIES.of(code) ?? null) : null;
}

/** « Chine (CN) », ou le code seul. */
export function codeLabel(code: string, name: string | null): string {
  return name === null ? code : `${name} (${code})`;
}
