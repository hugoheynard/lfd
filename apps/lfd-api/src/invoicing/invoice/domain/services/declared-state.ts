import type { InvoicePaymentDeclarationState } from "@lfd/backoffice-contracts";

/** Ce que le staff dit d'une facture, retraits compris ; `null` : il ne dit rien. */
export type DeclaredState = "unpaid" | "paid" | null;

/**
 * La déclaration en vigueur, lue sur les gestes du plus récent au plus ancien.
 *
 * Le dernier geste fait foi. Un retrait annule la déclaration d'impayé qu'il
 * suit — et celles inscrites d'affilée avant elle, sans quoi un impayé déclaré
 * deux fois survivrait à son retrait. Ce qui précédait reprend effet : une
 * facture dite « payée » avant l'impayé le redevient, une facture sans autre
 * geste reprend son état calculé, rejet bancaire compris.
 */
export function declaredStateOf(
  gestures: readonly { readonly state: InvoicePaymentDeclarationState }[],
): DeclaredState {
  let index = 0;
  while (gestures[index]?.state === "withdrawn") {
    index += 1;
    while (gestures[index]?.state === "unpaid") index += 1;
  }
  const state = gestures[index]?.state;
  return state === undefined || state === "withdrawn" ? null : state;
}
