import type { EventLineRequest } from "../../domain/services/event-line-content.js";

/** Une ligne telle que l'écran l'envoie ; `id` est `null` pour une ligne neuve. */
export interface EventLineInput extends Omit<EventLineRequest, "id" | "isNew"> {
  readonly id: string | null;
}

/** **Enregistrer les lignes d'une commande**, d'un bloc et dans l'ordre. */
export class SetEventOrderLinesCommand {
  constructor(
    readonly eventId: string,
    readonly orderId: string,
    readonly expectedRevision: number,
    readonly lines: readonly EventLineInput[],
    readonly staffUserId: string,
    /** La clé que l'écran a fabriquée pour CET enregistrement. */
    readonly intentKey: string,
  ) {}
}
