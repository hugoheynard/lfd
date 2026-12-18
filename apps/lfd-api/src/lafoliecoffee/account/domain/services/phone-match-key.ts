const NON_DIGIT = /[^0-9]/gu;
const LEADING_PLUS = /^\s*\+/u;
/** Le `(0)` que l'on écrit après l'indicatif : `+33 (0)6…`. */
const BRACKETED_TRUNK = /\(\s*0\s*\)/gu;
const INTERNATIONAL_ZEROS = "00";
const FRENCH_COUNTRY_CODE = "33";
const NATIONAL_TRUNK = "0";

/**
 * La **clé de rapprochement** d'un téléphone : deux graphies d'un même numéro
 * donnent la même clé.
 *
 * `PhoneNumber` garde la saisie telle quelle — c'est un libellé de contact —, et
 * c'est juste : reformater casserait un numéro étranger. Mais deux graphies d'un
 * même numéro doivent se reconnaître quand on cherche une personne ou qu'on
 * refuse un doublon. La règle :
 *
 * - seuls comptent le `+` de tête et les chiffres ; un préfixe `00` vaut `+` ;
 * - dans un numéro international, un `(0)` disparaît (`+33 (0)6…`) ;
 * - l'indicatif `+33` se ramène à la forme nationale : `+33 6…`, `0033 6…`,
 *   `+33 (0)6…` et `06…` donnent `06…` ;
 * - tout autre indicatif garde la forme internationale sans `+` : `+44 7911…`
 *   et `0044 7911…` donnent `447911…` ;
 * - un numéro sans indicatif garde ses chiffres. Un numéro étranger tapé en
 *   forme nationale ne rejoint donc pas sa forme internationale : sans le pays,
 *   rien ne le permet.
 *
 * Cette clé ne s'écrit jamais en base : elle se calcule de part et d'autre.
 *
 * ⚠️ L'adaptateur SQL des particuliers (`particular-sql.ts`, `PHONE_KEY`)
 * recopie la même règle en Postgres ; les deux changent ensemble.
 */
export function phoneMatchKey(raw: string): string {
  const digits = raw.replace(NON_DIGIT, "");
  const hasPlus = LEADING_PLUS.test(raw);
  if (!hasPlus && !digits.startsWith(INTERNATIONAL_ZEROS)) {
    return digits;
  }
  const cleaned = raw.replace(BRACKETED_TRUNK, "").replace(NON_DIGIT, "");
  const international = hasPlus ? cleaned : cleaned.slice(INTERNATIONAL_ZEROS.length);
  if (international.startsWith(FRENCH_COUNTRY_CODE)) {
    return NATIONAL_TRUNK + international.slice(FRENCH_COUNTRY_CODE.length);
  }
  return international;
}
