import type { ReorderDeliveryRoundPayload } from "@lfd/backoffice-contracts";

export class ReorderDeliveryRoundCommand {
  constructor(
    readonly roundId: string,
    readonly payload: ReorderDeliveryRoundPayload,
  ) {}
}
