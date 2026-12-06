import type { SetBinCapacityPayload } from "@lfd/backoffice-contracts";

/** Poser (`units`) ou retirer (`null`) UNE contenance de la grille. */
export class SetBinCapacityCommand {
  constructor(readonly payload: SetBinCapacityPayload) {}
}
