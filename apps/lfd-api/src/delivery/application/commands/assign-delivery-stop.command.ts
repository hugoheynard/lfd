import type { AssignDeliveryStopPayload } from "@lfd/backoffice-contracts";

export class AssignDeliveryStopCommand {
  constructor(
    readonly roundId: string,
    readonly payload: AssignDeliveryStopPayload,
  ) {}
}
