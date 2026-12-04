import type { AdjustmentDraftGesture } from "../../domain/entities/adjustment-draft.js";

/** **Le brouillon vivant d'un geste** sur une commande. */
export class GetAdjustmentDraftQuery {
  constructor(
    readonly gesture: AdjustmentDraftGesture,
    readonly orderId: string,
  ) {}
}
