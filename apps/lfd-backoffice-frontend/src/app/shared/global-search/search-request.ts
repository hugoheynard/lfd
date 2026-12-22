/** Ce qu'on cherche : un texte, ou un montant TTC exact. */
export type SearchRequest = { readonly text: string } | { readonly totalCents: number };

/** `49,09`, `49.9`, `1 234,50 €`, `49 €` — jamais `1209` (un numéro) ni `06.12` (un téléphone). */
const AMOUNT = /^(0|[1-9]\d{0,2}(?:\s?\d{3})*|[1-9]\d*)(?:[.,](\d{1,2}))?\s*(€)?$/u;

const CENTS_PER_EURO = 100;

/**
 * Lit la saisie. Un montant se reconnaît à ses centimes ou à son « € » : un
 * nombre nu reste un numéro de commande ou un SIRET.
 */
export function searchRequestOf(typed: string): SearchRequest {
  const text = typed.trim();
  const match = AMOUNT.exec(text);
  const [, euros = '', cents, sign] = match ?? [];
  if (match === null || (cents === undefined && sign === undefined)) {
    return { text };
  }
  return {
    totalCents:
      Number(euros.replace(/\s/gu, '')) * CENTS_PER_EURO + Number((cents ?? '').padEnd(2, '0')),
  };
}
