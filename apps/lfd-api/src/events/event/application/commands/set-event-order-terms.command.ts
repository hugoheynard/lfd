import type { EventDepositValue } from "../../domain/value-objects/event-deposit.js";
import type { EventSettlement } from "../../domain/value-objects/event-order-terms.js";

/** **Poser le client et le règlement** d'un événement, d'un bloc. */
export class SetEventOrderTermsCommand {
  constructor(
    readonly eventId: string,
    readonly companyId: string,
    readonly buyerUserId: string,
    readonly settlement: EventSettlement,
    readonly deposit: EventDepositValue | null,
    readonly staffUserId: string,
  ) {}
}
