import type { InvoiceVatBreakdown } from "@lfd/money";

/**
 * **Les textes que le corps v1 ne portait pas, figés ici** (`plan-bloc-invoicing.md`,
 * § 5.3) : une pièce v1 garde un remplacement sous forme de données
 * (`supplementReference`, `phrase`), et le rendu d'aujourd'hui en tirait ses
 * phrases. Le corps v2 porte les phrases elles-mêmes ; pour qu'une pièce v1
 * traduite s'imprime à l'octet près comme à son émission, ses mots sont
 * recopiés ici, sans lien avec `orders/supplement/` ni avec le rendu : un
 * texte changé ailleurs ne change pas une pièce déjà émise.
 *
 * Supprimé avec le traducteur, une fois la dernière pièce v1 convertie.
 */

const NBSP = " ";
const CEILING_KEY_PREFIX = "substitution_ceiling:";
const CEILING_WORDS = "ramené au prix commandé";
const CENTS_PER_EURO = 100;

/** La remise de plafond d'un complément, HT en centimes, sommée sur ses taux ; 0 sans remise. */
export function v1CeilingCentsOf(
  vat: Pick<InvoiceVatBreakdown, "categories">,
  supplementReference: string,
): number {
  const key = `${CEILING_KEY_PREFIX}${supplementReference}`;
  return vat.categories
    .flatMap((category) => category.allowances)
    .filter((part) => part.key === key)
    .reduce((total, part) => total + part.amountCents, 0);
}

/** `-80` → « -0,80 € » : l'écriture du papier v1, espace insécable compris. */
export function v1Euros(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const whole = String(Math.trunc(absolute / CENTS_PER_EURO)).replace(
    /\B(?=(\d{3})+(?!\d))/gu,
    NBSP,
  );
  const fraction = String(absolute % CENTS_PER_EURO).padStart(2, "0");
  return `${sign}${whole},${fraction}${NBSP}€`;
}

/** Sous les lignes du complément : la phrase, et la remise qui l'a ramené au prix commandé. */
export function v1PrintedMention(phrase: string, ceilingCents: number): string {
  return ceilingCents > 0 ? `${phrase} — ${CEILING_WORDS} : ${v1Euros(-ceilingCents)} HT` : phrase;
}

/** BT-127 d'une ligne du complément : la note dit où est la remise. */
export function v1LineNote(phrase: string, ceilingCents: number): string {
  return ceilingCents > 0 ? `${phrase}, ${CEILING_WORDS} par la remise de document` : phrase;
}
