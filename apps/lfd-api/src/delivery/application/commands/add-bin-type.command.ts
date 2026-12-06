import type { BinTypePayload } from "@lfd/backoffice-contracts";

/** Faire entrer un type de bac au catalogue. Rend son identifiant. */
export class AddBinTypeCommand {
  constructor(readonly payload: BinTypePayload) {}
}
