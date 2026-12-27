import type { CounterOpeningSettingsPayload } from "@lfd/backoffice-contracts";

/** Pose ce que le comptoir peut ouvrir, les deux interrupteurs ensemble. */
export class SetCounterOpeningSettingsCommand {
  constructor(
    readonly payload: CounterOpeningSettingsPayload,
    readonly staffUserId: string,
  ) {}
}
