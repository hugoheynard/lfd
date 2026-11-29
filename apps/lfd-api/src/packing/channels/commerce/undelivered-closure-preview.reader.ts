import type { UndeliveredGoods } from "../../domain/services/undelivered-goods.js";
import type { UndeliveredClosureOutcome } from "./packing-withdrawal.desk.js";

export type { UndeliveredGoods };

/**
 * Ce que le colisage répondrait, sans rien écrire, à la fermeture d'une
 * commande qui ne partira jamais : `closable` (aucune feuille, une feuille
 * déjà retirée, ou des bacs encore à portée de main), ou l'un des deux refus
 * de {@link UndeliveredClosureOutcome}.
 */
export type UndeliveredClosurePreview =
  "closable" | Exclude<UndeliveredClosureOutcome, "withdrawn">;

/**
 * L'aperçu, jusqu'où la commande est allée au colisage — l'instant où son bac
 * a été fermé, ou `null` (feuille ouverte, absente ou retirée) —, et ce que
 * deviendrait sa marchandise, selon son jour comparé à aujourd'hui. Les deux
 * derniers sont informatifs : l'écran les montre, l'équipe n'a rien à déclarer.
 */
export interface UndeliveredSheetPreview {
  readonly verdict: UndeliveredClosurePreview;
  readonly packedAt: Date | null;
  readonly goods: UndeliveredGoods;
}

/**
 * **« Le colisage lâcherait-il cette commande ? »** — l'aperçu de l'annulation
 * constatée (`plan-pointage-avant-facture.md`, § 30, mineurs), déclaré ET
 * implémenté par le colisage, lu par le commerce avant de proposer. Même
 * figure que {@link OrderPackingStateReader}.
 *
 * Une LECTURE sans verrou de feuille : un aperçu, pas une promesse — le geste
 * relit tout sous ses verrous, par `PackingWithdrawalDesk.closeUndelivered`.
 *
 * `packing → b2b` reste interdit : le colisage ne sait pas qui le lit.
 */
export abstract class UndeliveredClosurePreviewReader {
  abstract previewOf(serviceDay: string, orderId: string): Promise<UndeliveredSheetPreview>;
}
