import type { ManualQuotePayload } from "@lfd/backoffice-contracts";

/**
 * Créer un devis libre en brouillon. Rend l'identifiant du devis.
 * `intentKey` : la clé que l'écran a fabriquée — un double clic ne crée
 * qu'un devis, et ne prend qu'un numéro.
 */
export class CreateManualQuoteCommand {
  constructor(
    readonly payload: ManualQuotePayload,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
