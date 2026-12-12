import type { ManualQuotePayload } from "@lfd/backoffice-contracts";

/** Modifier un brouillon de devis : sa saisie entière, montants recalculés. */
export class ReviseManualQuoteCommand {
  constructor(
    readonly quoteId: string,
    readonly payload: ManualQuotePayload,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
