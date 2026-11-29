import type { SupplementLinesPayload } from "@lfd/contracts";

/** L'aperçu d'un complément, avant de le proposer (`le-pointage-et-les-rattrapages.md`). */
export class PreviewDeliveredSupplementQuery {
  constructor(
    /** La commande d'origine. */
    readonly orderId: string,
    /** Ce qui est parti en plus, chaque article une fois. */
    readonly lines: SupplementLinesPayload,
  ) {}
}
