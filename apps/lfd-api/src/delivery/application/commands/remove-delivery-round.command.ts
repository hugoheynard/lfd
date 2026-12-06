import type { RemoveDeliveryRoundPayload } from "@lfd/backoffice-contracts";

export class RemoveDeliveryRoundCommand {
  constructor(
    readonly roundId: string,
    readonly payload: RemoveDeliveryRoundPayload,
  ) {}
}
